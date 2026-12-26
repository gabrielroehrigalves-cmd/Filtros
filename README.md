# Filtros de foto

App de filtros para iPhone, instalado pela Tela de Início. As fotos são processadas no aparelho e não são enviadas a nenhum servidor.

## Instalar no iPhone

1. Abra o endereço do app no Safari.
2. Toque em Compartilhar e em **Adicionar à Tela de Início**.

## Câmera por momento

O botão da câmera mostra 12 momentos de foto (Comida, Pôr do sol, Fogos...) e 3 de vídeo. Cada um traz a receita, abre a câmera do iPhone e aplica o filtro na foto que volta.

- **Tirar foto agora** é o mais rápido. A foto passa pelo Safari, sem Modo Noite nem 48 MP.
- **Já tirei, escolher da galeria** é o de mais qualidade: tire na câmera da Apple e abra aqui.
- Vídeo tem só a receita: filtrar no navegador perderia qualidade.

O app nativo, que ajusta a câmera sozinho, fica em `ios/`. O GitHub monta o arquivo em Actions > Montar app iOS.

## Publicar

Settings > Pages > Deploy from a branch > `main` / root.

## Mexer nos filtros

Cada filtro é uma linha na lista `FILTROS` do `index.html`. Os valores que não aparecem vêm de `BASE`. Nos momentos, `passos` e `pro` são a receita (`pro` = só iPhone 18 Pro).

## Testar

Rode `testar()` no console do navegador. Deve responder `ok`.
