# Edit Lab 1.0.11 para Premiere no Windows

Baixe `EditLab-Setup-1.0.11.exe`, salve o projeto e feche o Premiere. Abra o instalador e clique em **Instalar**. A versão anterior do Edit Lab é preservada em `%LOCALAPPDATA%\EditLab\backups`.

Se o motor ainda não estiver preparado, mantenha marcada a opção de preparação. Ela abre o PowerShell para instalar as dependências e baixar os modelos. É necessário Python 3.11 ou uv e FFmpeg. Aguarde a conclusão antes de abrir o Premiere.

No Premiere, abra **Janela > Extensões > Edit Lab (Janela)**. Em Captions, selecione um áudio, vários áudios ou uma sequência aninhada e transcreva. Para vários áudios, os intervalos na timeline são preservados na transcrição.

O motor lê os arquivos de origem e os cortes de áudio. Efeitos, automação de volume e mixagem do Premiere não são reproduzidos nessa leitura. Clipes com velocidade alterada precisam ser exportados antes. O painel usa CEP e o instalador é um executável Windows próprio, sem assinatura Authenticode.

A integração com a timeline precisa ser confirmada dentro do Premiere. O SHA-256 do instalador acompanha o arquivo.
