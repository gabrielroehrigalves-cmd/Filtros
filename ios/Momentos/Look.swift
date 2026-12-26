import Foundation

/// Um filtro é só uma conta de cor. Não borra, não reduz e não corta nenhum pixel.
struct Look: Equatable {
    var warmth = 0.0        // + quente, - frio
    var contrast = 0.0      // + forte, - suave
    var saturation = 1.0    // 0 = preto e branco
    var fade = 0.0          // levanta o preto (cara de filme)
    var brightness = 0.0    // clareia ou escurece os tons médios
    var shadowTint = SIMD3<Double>(0, 0, 0)
    var highlightTint = SIMD3<Double>(0, 0, 0)

    static let none = Look()

    func apply(_ input: SIMD3<Double>) -> SIMD3<Double> {
        if self == .none { return input }
        let weights = SIMD3<Double>(0.2290, 0.6917, 0.0793) // luminância do Display P3
        func luma(_ v: SIMD3<Double>) -> Double { (v * weights).sum() }

        var c = input
        // 1. Temperatura: some nos extremos, para branco continuar branco.
        let y0 = luma(c)
        let mid = 4 * y0 * (1 - y0)
        c += SIMD3(0.10, 0.015, -0.10) * warmth * mid

        // 2. Saturação: cores já fortes recebem menos, para não "estourar".
        let y1 = luma(c)
        let chroma = c.max() - c.min()
        let s = saturation > 1 ? 1 + (saturation - 1) * (1 - 0.7 * min(max(chroma, 0), 1)) : saturation
        c = SIMD3(repeating: y1) + (c - SIMD3(repeating: y1)) * s

        // 3. Brilho, contraste e preto levantado, canal por canal.
        for i in 0..<3 {
            var x = min(max(c[i], 0), 1)
            x += brightness * 4 * x * (1 - x) * 0.25
            if contrast >= 0 {
                x += contrast * (x * x * (3 - 2 * x) - x)
            } else {
                x += -contrast * ((0.5 + (x - 0.5) * 0.8) - x)
            }
            c[i] = fade + x * (1 - fade)
        }

        // 4. Cor nas sombras e nas luzes.
        let y2 = min(max(luma(c), 0), 1)
        c += shadowTint * (1 - y2) * (1 - y2) + highlightTint * y2 * y2
        return c.clamped(lowerBound: SIMD3(repeating: 0), upperBound: SIMD3(repeating: 1))
    }

    /// Tabela de cores (RGBA Float32) que o Core Image aplica na placa de vídeo.
    func cube(size n: Int = 64) -> Data {
        var out = [Float](repeating: 1, count: n * n * n * 4)
        let k = 1 / Double(n - 1)
        var i = 0
        for b in 0..<n { for g in 0..<n { for r in 0..<n {
            let v = apply(SIMD3(Double(r) * k, Double(g) * k, Double(b) * k))
            out[i] = Float(v.x); out[i + 1] = Float(v.y); out[i + 2] = Float(v.z)
            i += 4
        }}}
        return out.withUnsafeBytes { Data($0) }
    }
}
