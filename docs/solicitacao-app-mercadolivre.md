# Solicitação de aplicação Mercado Livre — Kōura Impressões

## Dados confirmados

- Conta Mercado Livre: `wmbaempresa@hotmail.com`
- Username Mercado Livre: `ERICSON CORP.COMPANY`
- Uso: pessoal (somente a própria conta)
- Finalidade: gerenciar/ler anúncios de produtos
- Redirect URL: `https://kouradigital.com/api/mercadolivre/oauth/callback`
- Site: `https://kouradigital.com`

## Formulário oficial preenchido

Abra o link abaixo em um navegador normal (Chrome, Safari ou Edge), logado no Google como
`wmbaempresa@hotmail.com`, confira os dados e clique em **Enviar**:

https://docs.google.com/forms/d/e/1FAIpQLSdglfT6V0w9UtJqt9KCPnYJEk1ShIA-lTSaXmR3oSN0dHK86Q/viewform?usp=pp_url&entry.781358607=ERICSON+CORP.COMPANY&entry.881240388=Personal+use%3A+The+application+will+be+used+only+with+my+own+account.&entry.1738751695=Manage+product+listings&entry.143338791=K%C5%8Dura+Impress%C3%B5es+%28https%3A%2F%2Fkouradigital.com%29+will+use+the+Mercado+Livre+API+only+to+read+its+own+product+listings+%E2%80%94+title%2C+price%2C+stock%2C+photos+and+description+%E2%80%94+and+import+them+as+drafts+into+its+own+e-commerce+catalog.+The+application+does+not+create%2C+edit%2C+pause+or+publish+listings%2C+and+does+not+act+on+behalf+of+third+parties.+It+only+requires+read+access+to+items.&entry.93074389=https%3A%2F%2Fkouradigital.com%2Fapi%2Fmercadolivre%2Foauth%2Fcallback&entry.1288675380=https%3A%2F%2Fkouradigital.com

> Observação: o link acima é a versão com todos os campos pré-preenchidos. Se o navegador
> reclamar do login Google, entre primeiro em `wmbaempresa@hotmail.com` e abra o link novamente.

## Depois da aprovação (prazo informado pelo Mercado Livre: até 10 dias)

1. Acesse o DevCenter: https://developers.mercadolivre.com.br/devcenter
2. Abra a aplicação criada pelo Mercado Livre.
3. Habilite a permissão funcional **“Publicação e sincronização”** com escopo de **leitura**.
4. Copie o **Client ID** e o **Client Secret** da aplicação.
5. Atualize na Vercel:
   - `MERCADOLIVRE_CLIENT_ID`
   - `MERCADOLIVRE_CLIENT_SECRET`
6. Avise para eu rodar o deploy e testar a importação real de um `MLB...`.

O código do importador já está pronto e usa `client_credentials` com cache em
`koura:ml:app_token`, renovação automática e invalidação quando as credenciais mudam.
