import AVFoundation
import SwiftUI

final class Camera: NSObject, ObservableObject {
    // Estado da tela (sempre alterado na thread principal).
    @Published private(set) var moment = Moment.all[0]
    @Published private(set) var mode = CaptureMode.photo
    @Published private(set) var zoom = 1.0
    @Published private(set) var front = false
    @Published private(set) var zoomOptions = [1.0]
    @Published private(set) var recording = false
    @Published private(set) var busy = false
    @Published var message: String?
    @Published var ev = 0.0 { didSet { if ev != oldValue { refresh() } } }
    @Published var aperture: Double? { didSet { if aperture != oldValue { refresh() } } }
    @Published private(set) var apertureStops: [Double] = [] // vazio = lente de abertura fixa
    @Published var flash = false
    @Published var maxResolution = true

    let renderer = PreviewRenderer()

    /// Cópia do estado que a fila da câmera usa, para as duas threads não brigarem.
    private struct Plan {
        var moment: Moment, mode: CaptureMode, zoom: Double, front: Bool, ev: Double, aperture: Double?
        var fps: Double { mode == .slowmo ? 240 : (moment.fps > 60 ? 30 : moment.fps) }
        var look: Look { mode == .slowmo ? .none : moment.look }
        var hdr: Bool { mode == .video && moment.hdrVideo && look == .none }
        var fast: Bool { moment.manual != nil || (moment.slowestShutter ?? 1) <= 1.0 / 250 }
    }

    private typealias Lens = (device: AVCaptureDevice, base: Double)

    private let session = AVCaptureSession()
    private let queue = DispatchQueue(label: "momentos.camera")
    private let photoOutput = AVCapturePhotoOutput()
    private let movieOutput = AVCaptureMovieFileOutput()
    private let frameOutput = AVCaptureVideoDataOutput()
    private var videoInput: AVCaptureDeviceInput?
    private var audioInput: AVCaptureDeviceInput?
    private var lens: Lens?
    private var rotation: AVCaptureDevice.RotationCoordinator?
    private var photoLooks: [Int64: Look] = [:]
    private var movieLook = Look.none
    private var prepared = false

    // Usamos cada lente física separada: só assim dá para travar cor, foco e velocidade.
    private lazy var backLenses: [Lens] = {
        func find(_ type: AVCaptureDevice.DeviceType) -> AVCaptureDevice? {
            AVCaptureDevice.default(type, for: .video, position: .back)
        }
        var found: [Lens] = []
        if let d = find(.builtInUltraWideCamera) { found.append((d, 0.5)) }
        if let d = find(.builtInWideAngleCamera) { found.append((d, 1)) }
        if let d = find(.builtInTelephotoCamera) {
            let steps = (find(.builtInTripleCamera) ?? find(.builtInDualCamera))?
                .virtualDeviceSwitchOverVideoZoomFactors.map(\.doubleValue) ?? []
            found.append((d, steps.count == 2 ? steps[1] / steps[0] : steps.first ?? 2))
        }
        return found
    }()

    // MARK: Ligar e desligar

    func start() {
        AVCaptureDevice.requestAccess(for: .video) { allowed in
            guard allowed else { return self.say("Preciso da câmera. Libere em Ajustes > Momentos.") }
            self.queue.async {
                if !self.prepared {
                    self.prepared = true
                    self.frameOutput.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
                    self.frameOutput.alwaysDiscardsLateVideoFrames = true
                    self.frameOutput.setSampleBufferDelegate(self.renderer, queue: DispatchQueue(label: "momentos.preview"))
                    NotificationCenter.default.addObserver(self, selector: #selector(self.sceneMoved),
                                                           name: AVCaptureDevice.subjectAreaDidChangeNotification, object: nil)
                    let far = self.backLenses.last.map { $0.base >= 4 ? [$0.base * 2] : [] } ?? [] // 8x do iPhone 18 Pro
                    let options = Set(self.backLenses.map(\.base) + [1, 2] + far).sorted()
                    DispatchQueue.main.async { self.zoomOptions = options; self.rebuild() }
                }
                if !self.session.isRunning { self.session.startRunning() }
            }
        }
    }

    func stop() {
        queue.async {
            if self.movieOutput.isRecording { self.movieOutput.stopRecording() }
            self.session.stopRunning()
        }
    }

    // MARK: Escolhas da pessoa

    func choose(_ new: Moment) {
        guard !recording else { return }
        moment = new; mode = new.mode; front = new.front; zoom = new.zoom
        ev = new.ev; aperture = new.aperture
        rebuild()
    }

    func choose(mode new: CaptureMode) {
        guard !recording, new != mode else { return }
        mode = new
        rebuild()
    }

    func flip() {
        guard !recording else { return }
        front.toggle(); zoom = 1
        rebuild()
    }

    /// `final` = o dedo saiu da tela; só aí vale trocar de lente.
    func setZoom(_ value: Double, final: Bool) {
        zoom = min(max(value, front ? 1 : zoomOptions.first ?? 1), 15)
        if final && !recording && !front { rebuild() } else { refresh() }
    }

    // MARK: Montagem

    private var plan: Plan { Plan(moment: moment, mode: mode, zoom: zoom, front: front, ev: ev, aperture: aperture) }

    private func refresh() {
        let plan = self.plan
        queue.async { if self.videoInput != nil { self.control(plan) } }
    }

    private func rebuild() {
        let plan = self.plan
        renderer.use(plan.look)
        if plan.mode != .photo && AVCaptureDevice.authorizationStatus(for: .audio) == .notDetermined {
            AVCaptureDevice.requestAccess(for: .audio) { _ in self.queue.async { self.build(plan) } }
        } else {
            queue.async { self.build(plan) }
        }
    }

    private func build(_ plan: Plan) {
        guard !movieOutput.isRecording else { return }
        let chosen: Lens?
        if plan.front {
            let device = AVCaptureDevice.default(.builtInTrueDepthCamera, for: .video, position: .front)
                ?? AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front)
            chosen = device.map { (device: $0, base: 1.0) }
        } else {
            chosen = backLenses.last { $0.base <= plan.zoom + 0.01 } ?? backLenses.first
        }
        guard let chosen else { return say("Não encontrei a câmera.") }

        session.beginConfiguration()
        do {
            if videoInput?.device != chosen.device {
                let input = try AVCaptureDeviceInput(device: chosen.device)
                if let old = videoInput { session.removeInput(old) }
                guard session.canAddInput(input) else {
                    if let old = videoInput, session.canAddInput(old) { session.addInput(old) }
                    session.commitConfiguration()
                    return say("Esta lente não está disponível agora.")
                }
                session.addInput(input)
                videoInput = input
                rotation = AVCaptureDevice.RotationCoordinator(device: chosen.device, previewLayer: nil)
            }
            lens = chosen

            let isPhoto = plan.mode == .photo
            swap(isPhoto ? movieOutput : photoOutput, for: isPhoto ? photoOutput : movieOutput)
            if !session.outputs.contains(frameOutput), session.canAddOutput(frameOutput) { session.addOutput(frameOutput) }
            updateMicrophone(on: !isPhoto)

            session.automaticallyConfiguresCaptureDeviceForWideColor = isPhoto
            if isPhoto {
                session.sessionPreset = .photo
                photoOutput.maxPhotoQualityPrioritization = .quality
            } else {
                session.sessionPreset = .inputPriority
                try setVideoFormat(plan, chosen.device)
            }
        } catch {
            say("Erro na câmera: \(error.localizedDescription)")
        }
        if let c = frameOutput.connection(with: .video) {
            if c.isVideoRotationAngleSupported(90) { c.videoRotationAngle = 90 }
            if c.isVideoMirroringSupported {
                c.automaticallyAdjustsVideoMirroring = false
                c.isVideoMirrored = plan.front
            }
        }
        session.commitConfiguration()

        // Só depois do commit o formato final está valendo.
        if plan.mode == .photo {
            if let largest = chosen.device.activeFormat.supportedMaxPhotoDimensions.max(by: { $0.width < $1.width }) {
                photoOutput.maxPhotoDimensions = largest
            }
        } else if let c = movieOutput.connection(with: .video) {
            let format = chosen.device.activeFormat
            if c.isVideoStabilizationSupported {
                c.preferredVideoStabilizationMode = format.isVideoStabilizationModeSupported(.cinematicExtended) ? .cinematicExtended : .auto
            }
            if movieOutput.availableVideoCodecTypes.contains(.hevc) {
                movieOutput.setOutputSettings([AVVideoCodecKey: AVVideoCodecType.hevc], for: c)
            }
        }
        let stops = Self.stops(chosen.device.activeFormat)
        DispatchQueue.main.async { self.apertureStops = stops }
        control(plan)
    }

    private static func stops(_ format: AVCaptureDevice.Format) -> [Double] {
        #if compiler(>=6.4) // Xcode 27
        if #available(iOS 27, *), format.minLensAperture < format.maxLensAperture {
            return format.recommendedLensApertureStops.map { (Double($0) * 100).rounded() / 100 }
        }
        #endif
        return []
    }

    /// Fixa só a abertura; velocidade e ISO continuam automáticos. Devolve false se a lente não permite.
    private func setAperture(_ value: Double?, shutter: CMTime?, iso: Float?, on d: AVCaptureDevice) -> Bool {
        #if compiler(>=6.4)
        if #available(iOS 27, *), let value, d.activeFormat.minLensAperture < d.activeFormat.maxLensAperture {
            let f = min(max(Float(value), d.activeFormat.minLensAperture), d.activeFormat.maxLensAperture)
            let time = shutter ?? AVCaptureDevice.autoExposureDuration, gain = iso ?? AVCaptureDevice.autoISO
            guard d.activeFormat.supportsExposureModeCustom(lensAperture: f, duration: time, iso: gain) else { return false }
            d.setExposureModeCustom(lensAperture: f, duration: time, iso: gain)
            return true
        }
        #endif
        return false
    }

    private func swap(_ old: AVCaptureOutput, for new: AVCaptureOutput) {
        if session.outputs.contains(old) { session.removeOutput(old) }
        if !session.outputs.contains(new), session.canAddOutput(new) { session.addOutput(new) }
    }

    private func updateMicrophone(on: Bool) {
        if on, audioInput == nil, AVCaptureDevice.authorizationStatus(for: .audio) == .authorized,
           let mic = AVCaptureDevice.default(for: .audio), let input = try? AVCaptureDeviceInput(device: mic),
           session.canAddInput(input) {
            session.addInput(input); audioInput = input
        } else if !on, let input = audioInput {
            session.removeInput(input); audioInput = nil
        }
    }

    /// Procura o melhor formato 16:9 para o pedido (4K a 30, 4K a 24, 1080p a 240...).
    private func setVideoFormat(_ plan: Plan, _ device: AVCaptureDevice) throws {
        let targetWidth = plan.mode == .slowmo ? 1920.0 : 3840.0
        func topRate(_ f: AVCaptureDevice.Format) -> Double { f.videoSupportedFrameRateRanges.map(\.maxFrameRate).max() ?? 0 }
        func score(_ f: AVCaptureDevice.Format) -> Double {
            let size = CMVideoFormatDescriptionGetDimensions(f.formatDescription)
            guard Double(size.width) <= targetWidth, size.width * 9 == size.height * 16 else { return -1 }
            let sharp = Double(size.width) / targetWidth, smooth = min(topRate(f) / plan.fps, 1)
            let tenBit = CMFormatDescriptionGetMediaSubType(f.formatDescription) == kCVPixelFormatType_420YpCbCr10BiPlanarVideoRange
            return (plan.mode == .slowmo ? smooth * 10 + sharp : sharp * 10 + smooth) + (tenBit == plan.hdr ? 0.1 : 0)
        }
        guard let best = device.formats.max(by: { score($0) < score($1) }), score(best) > 0 else { return }
        try device.lockForConfiguration()
        defer { device.unlockForConfiguration() }
        device.activeFormat = best
        let rate = min(plan.fps, topRate(best))
        let duration = CMTime(value: 1, timescale: CMTimeScale(rate.rounded(.down)))
        device.activeVideoMinFrameDuration = duration
        device.activeVideoMaxFrameDuration = duration
        let wanted: [AVCaptureColorSpace] = plan.hdr ? [.HLG_BT2020, .P3_D65, .sRGB] : [.P3_D65, .sRGB]
        if let space = wanted.first(where: { best.supportedColorSpaces.contains($0) }) { device.activeColorSpace = space }
        device.automaticallyAdjustsVideoHDREnabled = false
        if best.isVideoHDRSupported { device.isVideoHDREnabled = plan.hdr }
        if plan.mode == .slowmo && rate < 240 { say("Esta lente filma no máximo a \(Int(rate)) quadros.") }
    }

    /// Aqui a receita do momento vira ajuste de verdade na câmera.
    private func control(_ plan: Plan) {
        guard let lens else { return }
        let d = lens.device, format = d.activeFormat
        do { try d.lockForConfiguration() } catch { return }
        defer { d.unlockForConfiguration() }

        d.videoZoomFactor = min(max(CGFloat(plan.zoom / lens.base), d.minAvailableVideoZoomFactor), d.maxAvailableVideoZoomFactor)

        func time(_ seconds: Double) -> CMTime {
            let t = CMTime(seconds: seconds, preferredTimescale: 1_000_000)
            return min(max(t, format.minExposureDuration), format.maxExposureDuration)
        }
        if let manual = plan.moment.manual, d.isExposureModeSupported(.custom) {
            let iso = min(max(Float(manual.iso * pow(2, plan.ev)), format.minISO), format.maxISO), shutter = time(manual.shutter)
            if !setAperture(plan.aperture, shutter: shutter, iso: iso, on: d) { d.setExposureModeCustom(duration: shutter, iso: iso) }
        } else {
            d.activeMaxExposureDuration = plan.moment.slowestShutter.map(time) ?? .invalid
            if !setAperture(plan.aperture, shutter: nil, iso: nil, on: d), d.isExposureModeSupported(.continuousAutoExposure) {
                d.exposureMode = .continuousAutoExposure
            }
            d.setExposureTargetBias(min(max(Float(plan.ev), d.minExposureTargetBias), d.maxExposureTargetBias))
        }

        if let kelvin = plan.moment.kelvin, d.isLockingWhiteBalanceWithCustomDeviceGainsSupported {
            var g = d.deviceWhiteBalanceGains(for: .init(temperature: Float(kelvin), tint: 0))
            let top = d.maxWhiteBalanceGain
            g.redGain = min(max(g.redGain, 1), top)
            g.greenGain = min(max(g.greenGain, 1), top)
            g.blueGain = min(max(g.blueGain, 1), top)
            d.setWhiteBalanceModeLocked(with: g)
        } else if d.isWhiteBalanceModeSupported(.continuousAutoWhiteBalance) {
            d.whiteBalanceMode = .continuousAutoWhiteBalance
        }

        if plan.moment.focusFar && !plan.front && d.isLockingFocusWithCustomLensPositionSupported {
            d.setFocusModeLocked(lensPosition: 1)
        } else if d.focusMode == .locked && d.isFocusModeSupported(.continuousAutoFocus) {
            d.focusMode = .continuousAutoFocus
        }
    }

    // MARK: Toque para focar

    /// `point` vai de 0 a 1 na tela em pé.
    func focus(at point: CGPoint) {
        aim(at: CGPoint(x: point.y, y: front ? point.x : 1 - point.x), once: true)
    }

    @objc private func sceneMoved() { DispatchQueue.main.async { self.aim(at: CGPoint(x: 0.5, y: 0.5), once: false) } }

    private func aim(at p: CGPoint, once: Bool) {
        let manual = moment.manual != nil, far = moment.focusFar && !front, aperture = self.aperture
        queue.async {
            guard let d = self.lens?.device, (try? d.lockForConfiguration()) != nil else { return }
            defer { d.unlockForConfiguration() }
            let focusMode: AVCaptureDevice.FocusMode = once ? .autoFocus : .continuousAutoFocus
            if !far, d.isFocusPointOfInterestSupported, d.isFocusModeSupported(focusMode) {
                d.focusPointOfInterest = p; d.focusMode = focusMode
            }
            if !manual, d.isExposurePointOfInterestSupported, d.isExposureModeSupported(.continuousAutoExposure) {
                d.exposurePointOfInterest = p
                if !self.setAperture(aperture, shutter: nil, iso: nil, on: d) { d.exposureMode = .continuousAutoExposure }
            }
            d.isSubjectAreaChangeMonitoringEnabled = once
        }
    }

    // MARK: Disparo

    func shoot() { mode == .photo ? takePhoto() : toggleRecording() }

    private func takePhoto() {
        let plan = self.plan, flash = self.flash, full = maxResolution
        queue.async {
            guard self.session.isRunning, let c = self.photoOutput.connection(with: .video), let d = self.lens?.device else { return }
            self.level(c)
            let hevc = self.photoOutput.availablePhotoCodecTypes.contains(.hevc)
            let s = AVCapturePhotoSettings(format: hevc ? [AVVideoCodecKey: AVVideoCodecType.hevc] : nil)
            // Momentos rápidos respeitam a velocidade pedida; os outros usam todo o processamento da Apple.
            s.photoQualityPrioritization = plan.fast ? .speed : .quality
            let sizes = d.activeFormat.supportedMaxPhotoDimensions.sorted { $0.width < $1.width }
            if let size = full && !plan.fast ? sizes.last : sizes.first { s.maxPhotoDimensions = size }
            let wantedFlash: AVCaptureDevice.FlashMode = flash ? .on : .off
            if self.photoOutput.supportedFlashModes.contains(wantedFlash) { s.flashMode = wantedFlash }
            self.photoLooks[s.uniqueID] = plan.look
            self.photoOutput.capturePhoto(with: s, delegate: self)
        }
    }

    private func toggleRecording() {
        let plan = self.plan, flash = self.flash
        queue.async {
            if self.movieOutput.isRecording { return self.movieOutput.stopRecording() }
            guard self.session.isRunning, let c = self.movieOutput.connection(with: .video) else { return }
            self.level(c)
            self.torch(flash)
            self.movieLook = plan.look
            self.movieOutput.startRecording(to: Saver.temporary("mov"), recordingDelegate: self)
        }
    }

    /// Deixa a foto em pé ou deitada de acordo com o celular.
    private func level(_ c: AVCaptureConnection) {
        let angle = rotation?.videoRotationAngleForHorizonLevelCapture ?? 90
        if c.isVideoRotationAngleSupported(angle) { c.videoRotationAngle = angle }
    }

    private func torch(_ on: Bool) {
        guard let d = lens?.device, d.hasTorch, (try? d.lockForConfiguration()) != nil else { return }
        d.torchMode = on ? .on : .off
        d.unlockForConfiguration()
    }

    private func say(_ text: String) { DispatchQueue.main.async { self.message = text } }

    private func save(_ work: @escaping () async throws -> String?) {
        Task { @MainActor in
            busy = true
            defer { busy = false }
            do { if let warning = try await work() { message = warning } } catch { message = error.localizedDescription }
        }
    }
}

extension Camera: AVCapturePhotoCaptureDelegate, AVCaptureFileOutputRecordingDelegate {
    func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
        let id = photo.resolvedSettings.uniqueID, data = photo.fileDataRepresentation()
        queue.async {
            let look = self.photoLooks.removeValue(forKey: id) ?? .none
            guard let data else { return self.say("A foto falhou. Tente de novo.") }
            self.save { try await Saver.photo(data, look: look) }
        }
    }

    func fileOutput(_ output: AVCaptureFileOutput, didStartRecordingTo url: URL, from connections: [AVCaptureConnection]) {
        DispatchQueue.main.async { self.recording = true }
    }

    func fileOutput(_ output: AVCaptureFileOutput, didFinishRecordingTo url: URL, from connections: [AVCaptureConnection], error: Error?) {
        DispatchQueue.main.async { self.recording = false }
        let usable = error == nil || (error as NSError?)?.userInfo[AVErrorRecordingSuccessfullyFinishedKey] as? Bool == true
        queue.async {
            self.torch(false)
            let look = self.movieLook
            guard usable else { return self.say("O vídeo falhou: \(error?.localizedDescription ?? "")") }
            self.save { try await Saver.video(url, look: look) }
        }
    }
}
