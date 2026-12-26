import AVKit
import SwiftUI

struct ContentView: View {
    @StateObject private var camera = Camera()
    @Environment(\.scenePhase) private var phase
    @AppStorage("grade") private var grid = true
    @State private var timer = 0
    @State private var countdown = 0
    @State private var showInfo = false
    @State private var focusPoint: CGPoint?
    @State private var pinchStart: Double?

    var body: some View {
        VStack(spacing: 10) {
            topBar
            viewfinder
            brightness
            moments
            Picker("Modo", selection: Binding(get: { camera.mode }, set: { camera.choose(mode: $0) })) {
                ForEach(CaptureMode.allCases, id: \.self) { Text($0.rawValue) }
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, 40)
            shutterRow
        }
        .disabled(countdown > 0)
        .background(Color.black.ignoresSafeArea())
        .onChange(of: phase, initial: true) { _, now in
            if now == .active { camera.start() } else if now == .background { camera.stop() }
        }
        .onCameraCaptureEvent { if $0.phase == .ended { press() } } // botões de volume e Controle da Câmera
        .sheet(isPresented: $showInfo) { InfoView(moment: camera.moment).presentationDetents([.medium, .large]) }
        .alert("Aviso", isPresented: Binding(get: { camera.message != nil }, set: { if !$0 { camera.message = nil } })) {
            Button("Entendi") {}
        } message: { Text(camera.message ?? "") }
    }

    private var topBar: some View {
        HStack {
            tool(camera.flash ? "bolt.fill" : "bolt.slash", "Flash", on: camera.flash) { camera.flash.toggle() }
            tool("timer", "Temporizador", text: timer == 0 ? nil : "\(timer)s", on: timer > 0) { timer = timer == 0 ? 3 : timer == 3 ? 10 : 0 }
            tool("grid", "Grade", on: grid) { grid.toggle() }
            Spacer()
            if !camera.apertureStops.isEmpty {
                Menu(camera.aperture.map { "f/" + $0.formatted(.number.precision(.fractionLength(0...2))) } ?? "f auto") {
                    Button("Automática") { camera.aperture = nil }
                    ForEach(camera.apertureStops, id: \.self) { stop in
                        Button("f/" + stop.formatted(.number.precision(.fractionLength(0...2)))) { camera.aperture = stop }
                    }
                }
                .font(.footnote.bold()).foregroundStyle(camera.aperture == nil ? .white : .yellow)
                .frame(minWidth: 56, minHeight: 44)
                .accessibilityLabel("Abertura da lente")
            }
            Button(camera.maxResolution ? "MÁX" : "12 MP") { camera.maxResolution.toggle() }
                .font(.footnote.bold()).foregroundStyle(camera.maxResolution ? .yellow : .white)
                .frame(minWidth: 56, minHeight: 44)
                .accessibilityLabel("Resolução")
            tool("info.circle", "Dicas deste momento", on: camera.moment.appleWins) { showInfo = true }
        }
        .padding(.horizontal, 8)
    }

    private func tool(_ icon: String, _ label: String, text: String? = nil, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 3) { Image(systemName: icon); if let text { Text(text).font(.footnote) } }
                .foregroundStyle(on ? .yellow : .white)
                .frame(minWidth: 44, minHeight: 44)
        }
        .accessibilityLabel(label)
    }

    private var viewfinder: some View {
        GeometryReader { geo in
            PreviewView(renderer: camera.renderer)
                .overlay { if grid { Grid3().stroke(.white.opacity(0.35), lineWidth: 0.5) } }
                .overlay {
                    if let p = focusPoint {
                        RoundedRectangle(cornerRadius: 4).stroke(.yellow, lineWidth: 1.5).frame(width: 72, height: 72).position(p)
                    }
                    if countdown > 0 { Text("\(countdown)").font(.system(size: 110, weight: .thin)) }
                }
                .overlay(alignment: .top) {
                    if camera.recording { Label("Gravando", systemImage: "record.circle").foregroundStyle(.red).padding(8) }
                    else if camera.busy { Label("Salvando…", systemImage: "arrow.down.circle").padding(8) }
                }
                .overlay(alignment: .bottom) { if !camera.front { zoomButtons } }
                .contentShape(Rectangle())
                .onTapGesture { p in
                    focusPoint = p
                    camera.focus(at: CGPoint(x: p.x / geo.size.width, y: p.y / geo.size.height))
                    Task { try? await Task.sleep(for: .seconds(1)); if focusPoint == p { focusPoint = nil } }
                }
                .gesture(MagnifyGesture()
                    .onChanged { g in
                        let start = pinchStart ?? camera.zoom
                        pinchStart = start
                        camera.setZoom(start * g.magnification, final: false)
                    }
                    .onEnded { _ in pinchStart = nil; camera.setZoom(camera.zoom, final: true) })
        }
        .aspectRatio(camera.mode == .photo ? 3 / 4 : 9 / 16, contentMode: .fit)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .frame(maxHeight: .infinity)
    }

    private var zoomButtons: some View {
        HStack(spacing: 6) {
            ForEach(camera.zoomOptions, id: \.self) { z in
                let active = z == camera.zoomOptions.last { $0 <= camera.zoom + 0.01 }
                Button((active ? camera.zoom : z).formatted(.number.precision(.fractionLength(0...1))) + "x") {
                    camera.setZoom(z, final: true)
                }
                .font(.footnote.bold())
                .foregroundStyle(active ? .yellow : .white)
                .frame(width: 44, height: 44)
                .background(.black.opacity(0.45), in: Circle())
            }
        }
        .padding(.bottom, 10)
    }

    private var brightness: some View {
        HStack {
            Image(systemName: "sun.min")
            Slider(value: $camera.ev, in: -2...2, step: 0.1).tint(.yellow).accessibilityLabel("Claridade")
            Image(systemName: "sun.max")
            Text(camera.ev.formatted(.number.precision(.fractionLength(1)).sign(strategy: .always(includingZero: false))))
                .font(.footnote.monospacedDigit()).frame(width: 40)
        }
        .padding(.horizontal)
    }

    private var moments: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(Moment.all) { m in
                    Button { camera.choose(m) } label: {
                        VStack(spacing: 4) {
                            Image(systemName: m.icon).font(.title3).frame(height: 26)
                            Text(m.name).font(.caption2).multilineTextAlignment(.center).lineLimit(2, reservesSpace: true)
                        }
                        .frame(width: 74).padding(.vertical, 6)
                        .foregroundStyle(m == camera.moment ? .black : .white)
                        .background(m == camera.moment ? Color.yellow : Color.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 12))
                    }
                }
            }
            .padding(.horizontal)
        }
        .disabled(camera.recording)
    }

    private var shutterRow: some View {
        HStack {
            Button { UIApplication.shared.open(URL(string: "photos-redirect://")!) } label: {
                Image(systemName: "photo.on.rectangle").font(.title2).frame(width: 60, height: 60)
            }
            .accessibilityLabel("Abrir Fotos")
            Spacer()
            Button(action: press) {
                ZStack {
                    Circle().stroke(.white, lineWidth: 4).frame(width: 74, height: 74)
                    RoundedRectangle(cornerRadius: camera.recording ? 6 : 31)
                        .fill(camera.mode == .photo ? .white : .red)
                        .frame(width: camera.recording ? 30 : 62, height: camera.recording ? 30 : 62)
                }
            }
            .accessibilityLabel(camera.mode == .photo ? "Tirar foto" : camera.recording ? "Parar" : "Gravar")
            Spacer()
            Button { camera.flip() } label: {
                Image(systemName: "arrow.triangle.2.circlepath.camera").font(.title2).frame(width: 60, height: 60)
            }
            .accessibilityLabel("Virar câmera")
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 28)
        .padding(.bottom, 8)
    }

    private func press() {
        guard countdown == 0 else { return }
        guard timer > 0, !camera.recording else { return camera.shoot() }
        Task {
            for n in stride(from: timer, to: 0, by: -1) {
                countdown = n
                try? await Task.sleep(for: .seconds(1))
            }
            countdown = 0
            camera.shoot()
        }
    }
}

struct Grid3: Shape {
    func path(in r: CGRect) -> Path {
        Path { p in
            for i in 1...2 {
                let x = r.width * CGFloat(i) / 3, y = r.height * CGFloat(i) / 3
                p.move(to: CGPoint(x: x, y: 0)); p.addLine(to: CGPoint(x: x, y: r.height))
                p.move(to: CGPoint(x: 0, y: y)); p.addLine(to: CGPoint(x: r.width, y: y))
            }
        }
    }
}

/// Explica o momento e dá a receita para a câmera da Apple.
struct InfoView: View {
    let moment: Moment
    @Environment(\.openURL) private var openURL

    var body: some View {
        List {
            Section {
                Label(moment.name, systemImage: moment.icon).font(.title2.bold())
                Text(moment.why)
                if moment.appleWins {
                    Label("Aqui a câmera da Apple faz melhor. Use a receita abaixo.", systemImage: "star.fill").foregroundStyle(.yellow)
                }
            }
            Section("Receita para a câmera da Apple") {
                ForEach(moment.apple, id: \.self) { Label($0, systemImage: "checkmark.circle") }
                Button("Abrir a câmera da Apple") {
                    var link = URLComponents(string: "shortcuts://run-shortcut")!
                    link.queryItems = [URLQueryItem(name: "name", value: moment.appleShortcut)]
                    openURL(link.url!)
                }
                .bold()
            }
            Section("Só na primeira vez") {
                Text("No app Atalhos, crie um atalho com a ação “Abrir Câmera”, escolha o modo \(moment.appleShortcut == "Momentos Retrato" ? "Retrato" : "Foto") e dê o nome “\(moment.appleShortcut)”.")
            }
        }
    }
}
