import AVFoundation
import CoreImage
import ImageIO
import Photos
import UniformTypeIdentifiers

/// Guarda no app Fotos o ORIGINAL intacto e, por cima, a versão com filtro.
/// Em Fotos > Editar > Reverter, o original volta inteiro.
enum Saver {
    enum Problem: LocalizedError {
        case unreadable, noPermission, exportUnavailable
        var errorDescription: String? {
            switch self {
            case .unreadable: "Não consegui ler a foto."
            case .noPermission: "Sem permissão para salvar em Fotos. Libere em Ajustes."
            case .exportUnavailable: "Este iPhone não conseguiu aplicar o filtro no vídeo."
            }
        }
    }

    private static let context = CIContext()

    /// Devolve um aviso se só o original pôde ser salvo.
    static func photo(_ data: Data, look: Look) async throws -> String? {
        let original = temporary("heic"), edited = temporary("heic")
        defer { remove(original, edited) }
        try data.write(to: original)
        var warning: String?
        if look != .none {
            do { try render(data, look: look, to: edited) }
            catch { warning = "Salvei sem filtro: \(error.localizedDescription)" }
        }
        let useEdit = look != .none && warning == nil
        let stored = try await store(original, as: .photo, edited: useEdit ? edited : nil, type: .heic)
        return warning ?? (stored ? nil : "Salvei a foto original, sem o filtro.")
    }

    static func video(_ url: URL, look: Look) async throws -> String? {
        let edited = temporary("mov")
        defer { remove(edited) }
        var warning: String?
        if look != .none {
            do { try await renderVideo(url, look: look, to: edited) }
            catch { warning = "Salvei sem filtro: \(error.localizedDescription)" }
        }
        let useEdit = look != .none && warning == nil
        // Se algo falhar aqui, o arquivo gravado NÃO é apagado.
        let stored = try await store(url, as: .video, edited: useEdit ? edited : nil, type: .quickTimeMovie)
        remove(url)
        return warning ?? (stored ? nil : "Salvei o vídeo original, sem o filtro.")
    }

    static func temporary(_ ext: String) -> URL {
        FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + "." + ext)
    }

    private static func remove(_ urls: URL...) { urls.forEach { try? FileManager.default.removeItem(at: $0) } }

    private static func render(_ data: Data, look: Look, to url: URL) throws {
        guard let source = CIImage(data: data, options: [.applyOrientationProperty: true]) else { throw Problem.unreadable }
        // Mantém data, local e lente. A rotação já foi aplicada nos pixels.
        var info = source.properties
        info[kCGImagePropertyOrientation as String] = 1
        if var tiff = info[kCGImagePropertyTIFFDictionary as String] as? [String: Any] {
            tiff[kCGImagePropertyTIFFOrientation as String] = 1
            info[kCGImagePropertyTIFFDictionary as String] = tiff
        }
        let result = LookFilter(look)(source).settingProperties(info)
        var options: [CIImageRepresentationOption: Any] = [
            CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): 0.95,
        ]
        // O "mapa de brilho" é o que faz a foto HDR do iPhone brilhar. Copiamos ele também.
        if let gain = CIImage(data: data, options: [.auxiliaryHDRGainMap: true, .applyOrientationProperty: true]) {
            options[.hdrGainMapImage] = gain
            try context.writeHEIFRepresentation(of: result, to: url, format: .RGBA8, colorSpace: displayP3, options: options)
        } else {
            try context.writeHEIF10Representation(of: result, to: url, colorSpace: displayP3, options: options)
        }
    }

    private static func renderVideo(_ url: URL, look: Look, to output: URL) async throws {
        let asset = AVURLAsset(url: url)
        let filter = LookFilter(look, size: 33)
        let composition = try await AVVideoComposition.videoComposition(with: asset, applyingCIFiltersWithHandler: { request in
            request.finish(with: filter(request.sourceImage), context: nil)
        })
        guard let export = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetHEVCHighestQuality) else {
            throw Problem.exportUnavailable
        }
        export.videoComposition = composition
        try await export.export(to: output, as: .mov)
    }

    private final class Flag { var value = true }

    private static func store(_ original: URL, as kind: PHAssetResourceType, edited: URL?, type: UTType) async throws -> Bool {
        guard await PHPhotoLibrary.requestAuthorization(for: .addOnly) == .authorized else { throw Problem.noPermission }
        let complete = Flag()
        try await PHPhotoLibrary.shared().performChanges {
            let request = PHAssetCreationRequest.forAsset()
            request.addResource(with: kind, fileURL: original, options: nil)
            guard let edited else { return }
            guard let placeholder = request.placeholderForCreatedAsset else { complete.value = false; return }
            let output = PHContentEditingOutput(placeholderForCreatedAsset: placeholder)
            output.adjustmentData = PHAdjustmentData(formatIdentifier: "app.momentos", formatVersion: "1", data: Data("look".utf8))
            do {
                try FileManager.default.copyItem(at: edited, to: output.renderedContentURL(for: type))
                request.contentEditingOutput = output
            } catch { complete.value = false }
        }
        return complete.value
    }
}
