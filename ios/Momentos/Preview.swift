import AVFoundation
import CoreImage
import Metal
import QuartzCore
import SwiftUI

let displayP3 = CGColorSpace(name: CGColorSpace.displayP3)!

/// Aplica a tabela de cores de um Look numa imagem, sem mudar o tamanho dela.
struct LookFilter {
    private let table: Data?
    private let size: Int

    init(_ look: Look, size: Int = 64) {
        self.size = size
        table = look == .none ? nil : look.cube(size: size)
    }

    func callAsFunction(_ image: CIImage) -> CIImage {
        guard let table else { return image }
        return image.applyingFilter("CIColorCubeWithColorSpace", parameters: [
            "inputCubeDimension": size, "inputCubeData": table, "inputColorSpace": displayP3,
        ])
    }
}

/// Mostra na tela, ao vivo, a imagem já com o filtro. Desenha direto na placa de vídeo.
final class PreviewRenderer: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
    private let metal = MTLCreateSystemDefaultDevice()!
    private lazy var commands = metal.makeCommandQueue()!
    private lazy var context = CIContext(mtlDevice: metal, options: [.cacheIntermediates: false])
    private let lock = NSLock()
    private var filter = LookFilter(.none)
    private var layer: CAMetalLayer?

    func use(_ look: Look) {
        let new = LookFilter(look, size: 32)
        lock.withLock { filter = new }
    }

    func attach(_ new: CAMetalLayer) {
        new.device = metal
        new.pixelFormat = .bgra8Unorm
        new.framebufferOnly = false
        new.colorspace = displayP3
        lock.withLock { layer = new }
    }

    func captureOutput(_ output: AVCaptureOutput, didOutput buffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        let (filter, layer) = lock.withLock { (self.filter, self.layer) }
        guard let pixels = CMSampleBufferGetImageBuffer(buffer), let layer, layer.drawableSize.width > 1,
              let drawable = layer.nextDrawable(), let work = commands.makeCommandBuffer() else { return }
        let image = filter(CIImage(cvPixelBuffer: pixels))
        let size = CGSize(width: drawable.texture.width, height: drawable.texture.height)
        let scale = max(size.width / image.extent.width, size.height / image.extent.height)
        let fitted = image
            .transformed(by: CGAffineTransform(scaleX: scale, y: scale))
            .transformed(by: CGAffineTransform(translationX: (size.width - image.extent.width * scale) / 2,
                                               y: (size.height - image.extent.height * scale) / 2))
        context.render(fitted, to: drawable.texture, commandBuffer: work,
                       bounds: CGRect(origin: .zero, size: size), colorSpace: displayP3)
        work.present(drawable)
        work.commit()
    }
}

final class MetalView: UIView {
    override class var layerClass: AnyClass { CAMetalLayer.self }

    override func layoutSubviews() {
        super.layoutSubviews()
        let scale = traitCollection.displayScale
        (layer as? CAMetalLayer)?.drawableSize = CGSize(width: bounds.width * scale, height: bounds.height * scale)
    }
}

struct PreviewView: UIViewRepresentable {
    let renderer: PreviewRenderer

    func makeUIView(context: Context) -> MetalView {
        let view = MetalView()
        if let layer = view.layer as? CAMetalLayer { renderer.attach(layer) }
        return view
    }

    func updateUIView(_ view: MetalView, context: Context) {}
}
