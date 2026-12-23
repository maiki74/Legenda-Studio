# Legenda Studio para Premiere Pro 2025

Edição CEP para Windows, com uma única janela e motor local.
O intervalo de versões declarado é Premiere 25.1 a 25.99.

## Instalação

1. Em **Code > Download ZIP**, baixe e extraia o repositório inteiro.
2. Salve os projetos e feche o Premiere.
3. Execute **Install-2025.cmd** na pasta **premiere-2025**.
4. Abra um projeto no Premiere e escolha **Janela > Extensões > Legenda Studio CEP (Janela)**.

O instalador prepara o motor, instala o painel para o usuário atual e habilita
PlayerDebugMode em CSXS.12 para carregar a extensão local sem assinatura.
Essa configuração é compartilhada com outras extensões CEP. As versões CEP
**English**, **Janela** e os painéis temporários de diagnóstico com os IDs
deste projeto são guardados em uma pasta de backup antes da instalação.
Outras extensões ficam intactas. O instalador informa o caminho do backup.

## Requisitos

- Windows de 64 bits e Premiere Pro 2025.
- GPU NVIDIA com driver compatível com CUDA 12.
- Internet e espaço para bibliotecas e modelo Whisper. O modelo usa cerca de
  3 GB e as bibliotecas podem ocupar vários GB adicionais.
- Python 3.12 de 64 bits. Se não encontrar uma instalação compatível, o
  instalador baixa o Python 3.12.10 do python.org e verifica o SHA-256 e a
  assinatura da Python Software Foundation antes de instalá-lo para o usuário.

O motor e o modelo existentes são reutilizados quando passam na verificação.
O painel inicia o motor local automaticamente quando a porta 47831 está livre.
Os dados de conexão permanecem no computador. A tradução é opcional e requer
instalação separada conforme **companion/README.md**.

## Uso e diagnóstico

Em **Estilo**, a grade mostra os estilos disponíveis. Use os filtros
**Todos**, **Contorno**, **3D** e **Limpos** para navegar. As abas **Animação**
e **Ajustes** controlam o movimento, a fonte, a cor, o contorno e a posição.
**Auto** agrupa palavras respeitando pausas e pontuação. Os limites de 1 a 12
palavras continuam disponíveis em Ajustes.

Os cartões mostram exemplos visuais dos estilos. A prévia em **Ajustes**
usa o motor de renderização e mostra o resultado com a fonte instalada.

O painel mostra separadamente o estado do motor e o da comunicação com o
Premiere. **Verificar** testa o acesso ao scripting e carrega o script
do painel sob demanda. Se o Premiere não responder, salve o trabalho e
reinicie o aplicativo. Caso a falha continue, verifique a instalação e as
atualizações disponíveis do Premiere antes de tentar transcrever.
O último teste fica em `%LOCALAPPDATA%\Legenda Studio\Diagnostics\premiere-bridge.json`.

Selecione um clipe direto com voz na timeline, escolha o estilo e clique em
**Gerar legendas**. Para revisar o texto antes de aplicar, use **Transcrever**.
Clipes aninhados e alterações de velocidade exigem exportação prévia do áudio.
Consulte **companion/README.md** para os detalhes de estilo e saída.

## Verificações de desenvolvimento

Execute `node premiere-2025/tests/test-panel.cjs` a partir da raiz do repositório.
Para testar apenas a cópia do painel, sem instalar ou alterar o registro, execute
`powershell -NoProfile -ExecutionPolicy Bypass -File .\premiere-2025\Install-2025.ps1 -StageOnly C:\caminho\novo`.
O destino deve ainda não existir.

O teste automatizado simula a ponte do host. A transcrição e a aplicação de
legendas na timeline dependem de validação dentro do Premiere.
Na versão 25.1, o carregamento do script corrigido e o teste `ping` foram
verificados no Premiere. A seleção também foi consultada sem editar a timeline.
