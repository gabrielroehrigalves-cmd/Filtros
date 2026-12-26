# Momentos: câmera com receitas

Você escolhe o momento (Comida, Pôr do sol, Show...). O app ajusta a câmera sozinho e mostra o filtro ao vivo.

## Como pôr no iPhone (iOS 18 ou mais novo)

**Com Mac:** abra `Momentos.xcodeproj` no Xcode, ligue o iPhone no cabo, escolha seu Apple ID em *Signing & Capabilities* e aperte ▶.

**Sem Mac:** coloque esta pasta num repositório do GitHub. O robô em `.github/workflows/montar.yml` monta o app num Mac da nuvem e entrega o `Momentos.ipa`. Instale com Sideloadly ou AltStore no computador.

Com Apple ID grátis, o app vence em 7 dias e precisa ser instalado de novo. Com conta de desenvolvedor paga, dura 1 ano.

## E a qualidade?

- Foto: o original é salvo inteiro. O filtro entra por cima, no mesmo tamanho. Em Fotos > Editar > Reverter, o original volta.
- Vídeo com filtro: o original também fica guardado. A versão com filtro é gravada de novo em alta qualidade.
- Momento "Natural" e modo Câmera lenta: sem filtro nenhum.

## O que só a câmera da Apple faz

Modo Noite longo, fundo desfocado do Retrato, Estilos Fotográficos, Live Photo e Panorama. Para esses casos, o botão ⓘ mostra a receita e abre a câmera da Apple por um atalho. A Apple não deixa um app mudar os ajustes da câmera dela, então a exposição você arrasta com o dedo.

## De onde vieram as receitas

A pesquisa leu **resumos de busca** (Brasil, EUA, Japão, Coreia, China, países de língua espanhola). Os vídeos e as páginas não puderam ser abertos.

| Vem da pesquisa | Fonte |
|---|---|
| Fogos: 1/250 a 1/500, ISO 100 a 400, foco travado | [Torras](https://torraslife.com/blogs/all/how-to-capture-fireworks-with-iphone), [Tom's Guide](https://www.tomsguide.com/how-to/7-tips-and-tricks-to-capture-fireworks-on-your-phone-like-a-pro), [PhoneArena](https://www.phonearena.com/news/How-to-photos-fireworks-smartphone-camera-iPhone-Android-tutorial_id100621) |
| Vídeo 24 qps, HDR desligado, Estabilização Aprimorada, Bloquear Câmera | [Moment](https://www.shopmoment.com/pt/blogs/journal/top-5-iphone-camera-settings-for-filmmakers) |
| 4K a 30 na maioria dos casos; câmera lenta 1080p a 120 ou 240 | [Wistia](https://wistia.com/learn/production/best-iphone-camera-settings-for-video), [Olhar Digital](https://olhardigital.com.br/2024/07/23/dicas-e-tutoriais/10-truques-para-gravar-videos-melhores-no-iphone/) |
| Selfie e retrato: exposição um pouco acima | [SMZDM, China](https://post.smzdm.com/p/aogn46m9/), [Toutiao, China](https://www.toutiao.com/zixun/7529033401723340800) |
| Pôr do sol: baixar a exposição até a cor aparecer | [Digital Camera World](https://www.digitalcameraworld.com/tech/iphones/take-control-of-your-iphones-exposure-trust-me-it-will-transform-your-images) |
| Comida: sem flash, luz de janela | [BCN Retail, Japão](https://www.bcnretail.com/market/detail/stk20260723_646335.html), [Engadget](https://www.engadget.com/cameras/how-to-improve-your-smartphone-photography-010037588.html) |
| Noite: Modo Noite e celular apoiado | [Apple](https://support.apple.com/es-lamr/102519) |

Quando a busca juntou várias páginas num resumo só, a fonte é a mais provável. Os outros números (Kelvin, exposição exata, cores) são **pontos de partida escolhidos por mim**. Mude tudo em `Momentos/Moment.swift`.
