import Foundation

enum CaptureMode: String, CaseIterable, Equatable {
    case photo = "Foto", video = "Vídeo", slowmo = "Câmera lenta"
}

/// Um "momento" = ajustes da lente (na hora do clique) + filtro de cor (depois).
struct Moment: Identifiable, Equatable {
    let id: String
    let name: String
    let icon: String                    // SF Symbol
    let why: String                     // explicação simples, aparece na tela
    var mode: CaptureMode = .photo
    var zoom = 1.0                      // 0.5, 1, 2, tele...
    var front = false
    var ev = 0.0                        // + claro, - escuro
    var kelvin: Double? = nil           // nil = automático
    var slowestShutter: Double? = nil   // teto do tempo de exposição, em segundos
    var manual: (shutter: Double, iso: Double)? = nil
    var aperture: Double? = nil         // iPhone 18 Pro: 1.48 a 4 (nil = automático)
    var focusFar = false                // foco travado no infinito
    var fps = 30.0
    var hdrVideo = false
    var look = Look.none
    var apple: [String]                 // a mesma receita, para a câmera da Apple
    var appleWins = false               // aqui a câmera da Apple faz melhor
    var appleShortcut = "Momentos Foto" // atalho que abre a câmera da Apple

    static func == (a: Moment, b: Moment) -> Bool { a.id == b.id }

    static let all: [Moment] = [
        Moment(id: "natural", name: "Natural", icon: "camera",
               why: "Sem filtro. Tudo no automático, com a maior qualidade.",
               hdrVideo: true,
               apple: ["Modo Foto", "Exposição 0", "Estilo Padrão"]),

        Moment(id: "retrato", name: "Retrato", icon: "person.crop.square",
               why: "Um pouco mais claro e suave, para a pele ficar bonita. Chegue perto.",
               zoom: 2, ev: 0.3,
               aperture: 1.48, look: Look(warmth: 0.15, contrast: -0.15, saturation: 1.03, brightness: 0.10),
               apple: ["Modo Retrato, 2x", "Exposição +0.3", "Profundidade f/2.8 a f/4"],
               appleWins: true, appleShortcut: "Momentos Retrato"),

        Moment(id: "selfie", name: "Selfie", icon: "face.smiling",
               why: "Câmera da frente, rosto mais iluminado. Olhe para a janela.",
               front: true, ev: 0.3,
               look: Look(warmth: 0.10, contrast: -0.20, saturation: 1.02, brightness: 0.12),
               apple: ["Câmera frontal", "Exposição +0.3", "Flash desligado"]),

        Moment(id: "comida", name: "Comida", icon: "fork.knife",
               why: "Zoom 2x para o prato não entortar. Sem flash, perto da janela.",
               zoom: 2, ev: 0.3,
               aperture: 2.8, look: Look(warmth: 0.30, contrast: 0.12, saturation: 1.18, brightness: 0.06),
               apple: ["Modo Foto, 2x", "Exposição +0.3", "Flash desligado", "Estilo quente, de leve"]),

        Moment(id: "cafe", name: "Café", icon: "cup.and.saucer",
               why: "Cara de filme antigo: preto mais claro e cor calma.",
               ev: -0.3,
               aperture: 1.48, look: Look(warmth: 0.25, contrast: -0.10, saturation: 0.86, fade: 0.06,
                          shadowTint: SIMD3(0.0, 0.012, 0.018), highlightTint: SIMD3(0.015, 0.005, -0.02)),
               apple: ["Modo Foto", "Exposição -0.3", "Estilo: Tom negativo, um pouco quente"]),

        Moment(id: "pordosol", name: "Pôr do sol", icon: "sunset",
               why: "Mais escuro, para o céu não ficar branco. A cor quente fica travada.",
               ev: -0.7, kelvin: 6200,
               look: Look(warmth: 0.25, contrast: 0.15, saturation: 1.15,
                          shadowTint: SIMD3(0.008, 0.0, 0.018), highlightTint: SIMD3(0.02, 0.0, -0.015)),
               apple: ["Modo Foto", "Segure o dedo no céu (Bloq. AE/AF)", "Exposição -0.7 a -1.0"]),

        Moment(id: "praia", name: "Praia e neve", icon: "sun.max",
               why: "Areia e neve enganam a câmera e a foto sai cinza. Aqui ela sai clara.",
               ev: 0.7, kelvin: 5500,
               aperture: 4.0, look: Look(warmth: 0.05, contrast: 0.10, saturation: 1.12),
               apple: ["Modo Foto", "Exposição +0.7", "Se o céu sumir, volte para +0.3"]),

        Moment(id: "paisagem", name: "Paisagem", icon: "mountain.2",
               why: "Lente aberta e cores vivas. Segure firme.",
               zoom: 0.5, ev: -0.3,
               look: Look(contrast: 0.20, saturation: 1.18),
               apple: ["Modo Foto, 0,5x", "Exposição -0.3", "48 MP (HEIF Máx.) ligado"]),

        Moment(id: "noite", name: "Noite na cidade", icon: "moon.stars",
               why: "Preto bem preto e luzes sem estourar. Encoste o celular em algo firme.",
               ev: -0.7, kelvin: 3900,
               aperture: 1.48, look: Look(warmth: -0.12, contrast: 0.18, saturation: 1.10,
                          shadowTint: SIMD3(0.0, 0.002, 0.008), highlightTint: SIMD3(0.015, 0.004, 0.0)),
               apple: ["Modo Foto com Modo Noite", "Exposição -0.3 a -0.7", "Apoie e espere o tempo todo"],
               appleWins: true),

        Moment(id: "fogos", name: "Fogos", icon: "fireworks",
               why: "Mais escuro, para a cor não virar branco. No iPhone 18 Pro, f/4 faz cada luz virar estrela.",
               ev: -1, kelvin: 4500, manual: (1.0 / 250, 800), aperture: 4, focusFar: true,
               look: Look(contrast: 0.10, saturation: 1.15),
               apple: ["Modo Foto, Modo Noite DESLIGADO", "Segure o dedo nos fogos (Bloq. AE/AF)",
                       "Exposição -1.0", "Segure o botão para tirar várias"]),

        Moment(id: "show", name: "Show e palco", icon: "music.mic",
               why: "Mais escuro, para o rosto do artista não virar uma bola branca.",
               zoom: 2, ev: -1.0, kelvin: 4500, slowestShutter: 1.0 / 125,
               look: Look(contrast: 0.12, saturation: 1.05),
               apple: ["Modo Foto, 2x ou mais", "Segure o dedo no artista", "Exposição -1.0", "Flash desligado"]),

        Moment(id: "acao", name: "Criança, pet, esporte", icon: "figure.run",
               why: "Clique muito rápido, para nada sair tremido. Precisa de bastante luz.",
               slowestShutter: 1.0 / 1000,
               look: Look(contrast: 0.08, saturation: 1.08),
               apple: ["Modo Foto", "Arraste o botão para o lado: várias fotos", "Prefira luz do dia"]),

        Moment(id: "neon", name: "Noite neon", icon: "lightbulb.led",
               why: "Sombra verde-azulada e luz vermelha. Fique perto de um letreiro.",
               ev: -0.7, aperture: 1.48,
               look: Look(contrast: 0.30, saturation: 1.10,
                          shadowTint: SIMD3(-0.02, 0.025, 0.030), highlightTint: SIMD3(0.09, -0.05, -0.04)),
               apple: ["Modo Foto, 1x", "Exposição -0.7", "Flash desligado"]),

        Moment(id: "dramatica", name: "Luz dramática", icon: "lamp.table",
               why: "Uma luz só, como um abajur, e o resto no escuro.",
               ev: -1, aperture: 1.48,
               look: Look(warmth: 0.20, contrast: 0.35, saturation: 1.04, highlightTint: SIMD3(0.02, 0.005, -0.015)),
               apple: ["Apague as outras luzes", "Exposição -1.0", "Velocidade mais rápida: mais contraste"]),

        Moment(id: "rua", name: "Rua preto e branco", icon: "building.2",
               why: "Sem cor e com sombra forte. A pessoa olha para a luz e a forma.",
               ev: -0.3, slowestShutter: 1.0 / 250,
               look: Look(contrast: 0.45, saturation: 0),
               apple: ["Modo Foto", "Exposição -0.3", "Estilo ou filtro P&B Dramático"]),

        Moment(id: "vlog", name: "Vlog e Reels", icon: "video",
               why: "4K a 30 quadros, imagem firme e cor leve.",
               mode: .video, fps: 30,
               look: Look(warmth: 0.08, contrast: 0.05, saturation: 1.06),
               apple: ["Vídeo 4K a 30 qps", "Vídeo HDR desligado", "Estabilização Aprimorada ligada"]),

        Moment(id: "cinema", name: "Cinema", icon: "film",
               why: "4K a 24 quadros, como no cinema. Mova o celular devagar.",
               mode: .video, ev: -0.3, kelvin: 5200, aperture: 1.48, fps: 24,
               look: Look(warmth: 0.05, contrast: 0.15, saturation: 0.95,
                          shadowTint: SIMD3(-0.004, 0.008, 0.018), highlightTint: SIMD3(0.018, 0.004, -0.012)),
               apple: ["Vídeo 4K a 24 qps", "Vídeo HDR desligado", "Bloquear Câmera ligado"]),

        Moment(id: "lenta", name: "Câmera lenta", icon: "slowmo",
               why: "Até 240 quadros por segundo. Precisa de bastante luz.",
               mode: .slowmo, fps: 240,
               apple: ["Modo Câmera Lenta", "1080p a 240 qps", "Luz do dia"]),
    ]
}
