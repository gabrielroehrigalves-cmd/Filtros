# Momentos: câmera com receitas

Você escolhe o momento (Comida, Pôr do sol, Show...). O app ajusta a câmera sozinho e mostra o filtro ao vivo.

## Como pôr no iPhone (iOS 18 ou mais novo)

**Com Mac:** abra `ios/Momentos.xcodeproj` no Xcode, ligue o iPhone no cabo, escolha seu Apple ID em *Signing & Capabilities* e aperte ▶.

**Sem Mac:** no GitHub, abra Actions > Montar app iOS, entre na última execução verde e baixe o `Momentos-xcode-27` (tem a abertura variável do iPhone 18 Pro) ou, se ele não existir, o `Momentos-macos-15-intel`. Dentro está o `Momentos.ipa`. Instale com Sideloadly ou AltStore no computador.

Com Apple ID grátis, o app vence em 7 dias e precisa ser instalado de novo. Com conta de desenvolvedor paga, dura 1 ano.

## E a qualidade?

- Foto: o original é salvo inteiro. O filtro entra por cima, no mesmo tamanho. Em Fotos > Editar > Reverter, o original volta.
- Vídeo com filtro: o original também fica guardado. A versão com filtro é gravada de novo em alta qualidade.
- Momento "Natural" e modo Câmera lenta: sem filtro nenhum.

## O que só a câmera da Apple faz

Modo Noite longo, fundo desfocado do Retrato, Estilos Fotográficos, Live Photo e Panorama. Para esses casos, o botão ⓘ mostra a receita e abre a câmera da Apple por um atalho. A Apple não deixa um app mudar os ajustes da câmera dela, então a exposição você arrasta com o dedo.

## De onde vieram as receitas

**Vídeos com a fala lida inteira (2):**

- [The BEST iPhone 18 Pro Camera Settings](https://www.youtube.com/watch?v=jy_Gc12cS80), Pedja Bunjevac, em inglês: 4K a 24 ou 30, HDR de vídeo desligado para um visual natural, balanço de branco travado se a luz não muda, velocidade igual ao dobro dos quadros (30 qps = 1/60), f/1.48 para borrar o fundo, f/2.8 ou f/4 para deixar tudo nítido.
- [Ative esses ajustes da câmera](https://www.youtube.com/watch?v=e8IoWZjH7Io), EntendendoiPhone, em português: grade e nível ligados, preservar ajustes, controle de macro.

**Vídeos assistidos, com cenas e fala (3):**

- [@maualbornoz](https://www.instagram.com/reel/Dd2Efq8okOw/): nos fogos, abertura f/4 cria destellos (estrelas) nas luzes.
- [@mrhapps](https://www.instagram.com/reel/Dg35wuWNfBS/): os controles do iPhone 18 Pro. Abertura f/1.48 borra o fundo e f/4 deixa tudo nítido; balanço de branco corrige a cor; foco manual; velocidade mais rápida dá menos luz e mais contraste.
- [@prequelapp](https://www.instagram.com/p/DfHaSH5Mo93/): efeito Neon, vermelho de um lado e verde-azulado do outro. É um anúncio, sem receita de câmera.

O YouTube bloqueou os outros vídeos (pediu login). O resto veio de **resumos de busca**, não das páginas abertas:

| Receita | Fonte |
|---|---|
| iPhone 18 Pro: abertura, velocidade e balanço de branco na câmera da Apple | [Apple](https://support.apple.com/guide/iphone/use-advanced-camera-tools-ipht182e41vsz41/ios), [MacRumors](https://www.macrumors.com/how-to/iphone-18-pro-adjust-camera-shutter-speed/) |
| Fogos sem abertura variável: 1/250 a 1/500, ISO 100 a 400, foco travado | [Torras](https://torraslife.com/blogs/all/how-to-capture-fireworks-with-iphone), [Tom's Guide](https://www.tomsguide.com/how-to/7-tips-and-tricks-to-capture-fireworks-on-your-phone-like-a-pro) |
| Céu claro e contraluz: -0.3 a -0.7 | [blog coreano](https://lgforyou.com/%EC%95%84%EC%9D%B4%ED%8F%B0-%EC%B9%B4%EB%A9%94%EB%9D%BC-%EC%84%A4%EC%A0%95%EA%B0%92-%EC%9D%B8%EC%8A%A4%ED%83%80-%EA%B0%90%EC%84%B1-%EC%82%AC%EC%A7%84-%EC%B5%9C%EC%A0%81%ED%99%94-%ED%8C%81/) |
| Pôr do sol e noite: baixar a exposição | [iPhone Photography School: pôr do sol](https://iphonephotographyschool.com/sunset-photography/), [noite](https://iphonephotographyschool.com/shoot-at-night/) |
| Noite no 1x; f/4 transforma luzes em estrelas | [focalfun](https://focalfun.com/iphone-night-photography-tips/), [Lemon8, Japão](https://www.lemon8-app.com/@misamisa_iphone/7687830098321424912?region=jp) |
| Comida: janela, sem flash, subir a exposição só até ficar claro | [Booth Summer](https://www.boothsummer.com/en/posts/food-photography-tips), [BCN Retail, Japão](https://www.bcnretail.com/market/detail/stk20260723_646335.html) |
| Selfie: exposição um pouco acima | [SMZDM, China](https://post.smzdm.com/p/aogn46m9/) |
| Câmera lenta a 120 ou 240 | [Wistia](https://wistia.com/learn/production/best-iphone-camera-settings-for-video) |

Quando a busca juntou várias páginas num resumo só, a fonte é a mais provável. Os outros números (Kelvin, exposição exata, cores, 1/1000 e 1/125) são **pontos de partida**, não vieram de vídeo. Mude tudo em `Momentos/Moment.swift`.
