# Edit Lab 1.0.24 para Premiere no Windows

Baixe [EditLab-Setup-1.0.24.exe](https://github.com/maiki74/Legenda-Studio/raw/refs/heads/main/Edit-Lab/EditLab-Setup-1.0.24.exe), salve o projeto e feche o Premiere. Abra o instalador e clique em **Instalar**. A versão anterior do Edit Lab é preservada em `%LOCALAPPDATA%\EditLab\backups`.

## Adiantar ou atrasar todas as legendas

Abra a legenda em **Captions → Legendas geradas** ou transcreva um clipe para edição. Em **Ajustes → Mover todas as legendas**, escolha **Segundos** ou **Quadros** e digite o valor. Se o texto aparece depois da fala, use **Adiantar**. Se aparece antes, use **Atrasar**.

Os cliques se somam. **Restaurar** desfaz o deslocamento acumulado antes de outras edições de tempo. O painel avisa quando precisa encurtar uma legenda na borda do clipe e bloqueia ajustes que removeriam um bloco inteiro. Confira os tempos e clique em **Atualizar legendas** ou **Gerar legendas**.

A versão 1.0.24 usa Parakeet PT-BR na CPU, sem leitura extra para cache de transcrição. O alinhamento manual mantém um cache separado. Em MOVs longos, o motor reaproveita quadros estáticos e transparentes consecutivos. A preparação do motor inclui o [alinhador de português](https://huggingface.co/jonatasgrosman/wav2vec2-large-xlsr-53-portuguese).

O Edit Lab usa Parakeet PT-BR por padrão para transcrição em português. Os tempos das palavras são gerados pelo próprio modelo. Outros idiomas e a detecção automática continuam usando Whisper. O modelo PT-BR é [uma adaptação de Parakeet](https://huggingface.co/alefiury/parakeet-tdt-v3-ptBR-30s-onnx), licenciada sob CC BY 4.0.

Se o motor ainda não estiver preparado, mantenha marcada a opção de preparação. Ela abre o PowerShell para instalar as dependências e baixar os modelos. É necessário Python 3.11 ou uv e FFmpeg. Aguarde a conclusão antes de abrir o Premiere.

No Premiere, abra **Janela > Extensões > Edit Lab (Janela)**. Em Captions, selecione um áudio, vários áudios ou uma sequência aninhada e transcreva. Para vários áudios, os intervalos na timeline são preservados na transcrição.

Em **Captions > Estilo** ou **Ajustes**, use **Tempo na tela** para escolher duração fixa, duração mínima e tempo adicional após a fala. Depois da transcrição, abra **Editar na linha do tempo** para arrastar blocos e bordas. A duração fixa pode deslocar os blocos seguintes e precisa caber no clipe.

A versão 1.0.20 mostra e permite editar o timecode relativo ao MOV em todos os blocos. Use Início (TC) e Fim (TC) no formato horas:minutos:segundos:quadros. Os campos em segundos continuam disponíveis.

Em **Editar texto e timing**, cada bloco tem os botões **− Tempo** e **+ Tempo**. Escolha o passo em segundos. Com **Mover blocos seguintes** ligado, encurtar adianta os seguintes e alongar desloca os que precisarem de espaço. A alteração fica no conjunto atual. Clique em **Atualizar legendas** para aplicar ao MOV.

A pontuação fica desativada por padrão na saída. Ative **Manter pontuação nas legendas** em Estilo ou Ajustes para preservá-la. Para remover pontuação de um MOV existente, abra a legenda gerada e clique em **Atualizar legendas**.

**Editar blocos** fica no topo do painel. Cada bloco tem controles de tempo e exclusão, com opção de desfazer. Novas legendas começam em branco. Ao editar uma legenda existente, escolher um estilo preserva a cor atual. Use **Usar cor do estilo** para aplicar a cor do estilo.

Em **Idioma e transcrição**, escolha o idioma da fala e a sensibilidade. O modo sensível é o padrão e ajuda com gritos e falas curtas. Se uma fala ainda sumir, tente **Sem filtro de silêncio** e revise a transcrição.

Para editar uma legenda existente, selecione o MOV da legenda na timeline e abra o painel, ou use **Captions > Legendas geradas**. O texto e os tempos são recuperados do histórico em `%LOCALAPPDATA%\EditLab\caption-projects.json`. Guarde esse arquivo junto dos projetos.

O motor lê os arquivos de origem e os cortes de áudio. Efeitos, automação de volume e mixagem do Premiere não são reproduzidos nessa leitura. Clipes com velocidade alterada precisam ser exportados antes. O painel usa CEP e o instalador é um executável Windows próprio, sem assinatura Authenticode.

A integração com a timeline precisa ser confirmada dentro do Premiere. O SHA-256 do instalador acompanha o arquivo.
