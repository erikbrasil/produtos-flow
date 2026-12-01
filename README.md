# Produtos Flow

Script do Tampermonkey que marca produtos nos cortes do Flow, no YouTube Studio.

- Lê a **transcrição do corte** e acha os livros, os autores e os assuntos que são **falados** (ex.: "o livro do Celso Furtado", Keynes, Marx).
- Também usa o título, o convidado do episódio e uma lista de assuntos.
- **Mostra uma prévia** para você escolher o que entra, e avisa quantos produtos faltam para não sobrar buraco.
- Coloca cada produto perto do minuto em que ele é falado.
- **Para duas vezes para você conferir.** Nunca clica em Pronto, Salvar ou Publicar.

## Instalar (uma vez só)

Funciona no **Opera GX, Chrome, Edge e Brave**.

1. Instale a extensão **Tampermonkey** (no Opera GX, pela loja de extensões do Opera).
2. Abra a página de extensões (`opera://extensions`, `chrome://extensions` ou `edge://extensions`):
   - ligue o **Modo de desenvolvedor**;
   - no Tampermonkey, clique em **Detalhes** e ligue:
     - **Permitir scripts de usuário**;
     - **Permitir acesso aos URLs de arquivo** (para ele ler as transcrições do seu PC);
     - **Acesso ao site: Em todos os sites**.
   - Feche e abra o navegador.
3. Abra este link e clique em **Instalar**:
   **https://raw.githubusercontent.com/erikbrasil/produtos-flow/main/produtos-flow.user.js**

   Se o link só mostrar o código: Tampermonkey → Painel → Utilitários → **Importar do URL** → cole o link → Instalar.

## Primeira vez no Studio: a pasta das transcrições

1. No Studio, clique na **sacola** (botão redondo no canto de baixo, à direita).
2. Clique em **Pasta** e cole o **endereço da pasta** onde ficam as suas transcrições.
   - No Explorer: abra a pasta, clique na barra de endereço lá em cima e aperte **Ctrl+C**.
   - Exemplo: `C:\Users\SEU_NOME\Videos\flow`
   - Ele procura nessa pasta e em até 3 subpastas para dentro.
3. A transcrição (`.srt`, `.txt` ou `.vtt`) precisa ter o **mesmo nome do arquivo do vídeo** que você subiu.
   Ex.: vídeo `CORTE X.mp4` → transcrição `CORTE X.srt` (ou `CORTE X.transcricao.txt`).

Daí em diante, ao abrir a sacola em cada vídeo, ele acha a transcrição sozinho e mostra um ✓ verde.

- Apareceu **"O Tampermonkey não deixou ler a pasta"**: confira o passo 2 do "Instalar" e aperte F5.
- Reserva: o link **"escolher de outro jeito"** escolhe a pasta pela janela do navegador (vale até recarregar a aba).
- Sem transcrição, ele pode usar a **legenda automática do YouTube** (botão "Usar a legenda do YouTube").

## Usar

1. Abra o corte em **Detalhes** (rascunho ou vídeo publicado).
2. Clique na sacola e em **▶ INICIAR**. A janela de produtos do Studio já abre.
3. **Prévia:** desmarque o que não combina. Se o botão mostrar "faltam N", clique em **Mais sugestões**. Depois clique em **Marcar**.
4. **Parada 1:** confira os produtos na janela do Studio e clique em **Está certo — marcar os tempos**.
5. **Parada 2:** confira os tempos e clique em **Pronto** no Studio. Em vídeo publicado, clique também em **Salvar**.

Dicas:
- **Assunto do corte:** quando o título não diz o assunto, escreva 2 ou 3 palavras (ex.: `economia, juros`) antes do INICIAR.
- **ChatGPT:** **✦ Pedido pro ChatGPT** copia um pedido pronto e abre o ChatGPT. Cole lá, copie a resposta e clique em **⤓ Colar resposta**.
- As notinhas do fundo podem ser desligadas em **⚙ Ajustes**.

## Atualizar

O botão **↻** no topo do painel confere se tem versão nova. Quando tem, aparece a faixa azul **"Versão nova · Atualizar"**: clique, depois em **Atualizar** na tela do Tampermonkey e aperte **F5** no Studio.

## Problemas

| Problema | O que fazer |
|---|---|
| A sacola não aparece | Confira o passo 2 do "Instalar", feche e abra o navegador e aperte F5 no Studio. |
| "O Tampermonkey não deixou ler a pasta" | Ligue **Permitir acesso aos URLs de arquivo** e **Acesso ao site: Em todos os sites** (passo 2) e aperte F5. |
| "Não achei a transcrição de …" | A transcrição precisa ter o mesmo nome do arquivo do vídeo e estar dentro da pasta (ou das subpastas). Se ela fica em outra pasta, clique em **trocar pasta** e cole a pasta de cima. |
| Veio produto sem nada a ver | Desmarque na prévia e use **⚑ Avisar erro** (abre um aviso aqui no GitHub). |
| Deu erro no meio | Clique em **▶ INICIAR** de novo. Nada é salvo sozinho. |
