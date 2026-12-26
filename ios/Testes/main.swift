// Testa receitas e filtros sem precisar de iPhone:
//   swiftc Momentos/Look.swift Momentos/Moment.swift Testes/main.swift -o teste && ./teste
// Com argumentos (id entrada.rgb saida.rgb) aplica o filtro num arquivo RGB cru de 8 bits.
import Foundation

let args = CommandLine.arguments
if args.count == 4 {
    let look = Moment.all.first { $0.id == args[1] }!.look
    var d = [UInt8](try! Data(contentsOf: URL(fileURLWithPath: args[2])))
    for i in stride(from: 0, to: d.count, by: 3) {
        let v = look.apply(SIMD3(Double(d[i]), Double(d[i + 1]), Double(d[i + 2])) / 255)
        for k in 0..<3 { d[i + k] = UInt8((v[k] * 255).rounded()) }
    }
    try! Data(d).write(to: URL(fileURLWithPath: args[3]))
    exit(0)
}

var fails = 0
func check(_ ok: Bool, _ msg: String) { if !ok { fails += 1; print("FALHOU:", msg) } }

check(Set(Moment.all.map(\.id)).count == Moment.all.count, "ids repetidos")
for m in Moment.all {
    check((-2...2).contains(m.ev), "\(m.id): exposição fora do limite")
    check(m.kelvin.map { (2500...8000).contains($0) } ?? true, "\(m.id): kelvin")
    check(m.aperture.map { (1.48...4).contains($0) } ?? true, "\(m.id): abertura")
    check(!m.apple.isEmpty && !m.why.isEmpty, "\(m.id): sem texto")
    check(m.mode != .photo || !m.hdrVideo || m.look == .none, "\(m.id): HDR com filtro")
    // Do preto ao branco, a imagem nunca pode inverter nem perder tons.
    var last = -1.0, distinct = Set<Int>()
    for i in 0...1023 {
        let v = m.look.apply(SIMD3(repeating: Double(i) / 1023))
        let y = (v * SIMD3(0.2290, 0.6917, 0.0793)).sum()
        check(y >= last - 1e-9, "\(m.id): tom invertido em \(i)")
        last = y; distinct.insert(Int((y * 1023).rounded()))
    }
    check(distinct.count > 700, "\(m.id): só \(distinct.count) tons de 1024")
    check(last > 0.88, "\(m.id): branco ficou \(last)")
}
check(Look.none.apply(SIMD3(0.2, 0.5, 0.9)) == SIMD3(0.2, 0.5, 0.9), "Natural mudou a cor")
let bw = Look(saturation: 0).apply(SIMD3(0.9, 0.1, 0.3))
check(abs(bw.x - bw.y) < 1e-9 && abs(bw.y - bw.z) < 1e-9, "P&B com cor")

// Ordem da tabela: vermelho muda mais rápido (é o que o Core Image espera).
let c = Look.none.cube(size: 4).withUnsafeBytes { Array($0.bindMemory(to: Float.self)) }
check(c.count == 256 && c[4] > 0.3 && c[5] == 0 && c[16] == 0 && c[17] > 0.3 && c[3] == 1, "ordem da tabela")
print(fails == 0 ? "OK: \(Moment.all.count) momentos testados" : "\(fails) falhas")
exit(fails == 0 ? 0 : 1)
