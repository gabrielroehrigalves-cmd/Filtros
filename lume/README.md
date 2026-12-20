# Lume

Editor local de foto e vídeo. Abra esta pasta em um terminal com Node.js 20 ou mais recente, execute `npm start` e visite http://127.0.0.1:4173. Não exige instalação de dependências do npm. Para verificar o servidor, execute `npm test`. Para converter WebM em MP4, instale FFmpeg com suporte a H.264.

## Usar

Importe uma foto ou vídeo no Chrome, escolha um tratamento e ajuste a intensidade. A tecla B alterna a comparação com o original. Use Ctrl+Z para desfazer. Salve o arquivo de projeto para editar depois. Mantenha a aba ativa ao gravar vídeo. Os arquivos salvos no servidor ficam em .lume, fora do controle de versão.

## Criar uma receita

Em presets.json cada entrada tem identificador estável, nome, grupo, categoria e parâmetros. O motor em engine.js recebe a mídia e compõe o tratamento com luz, cor, HSL, textura e camadas. A intensidade varia entre zero e um. A exposição está em EV. Contraste e saturação são variações relativas ao valor neutro. As simulações de filme, reflexos e ruído usam processamento local.

## Escopo

Versão experimental independente, com 304 estudos visuais. Os efeitos de estilo são aproximações artísticas. O editor não inclui modelos de IA, processamento biométrico nem reprodução exata de outro produto. O vídeo usa MediaRecorder em tempo real, com possíveis perdas de quadros. Para uso individual em localhost.
