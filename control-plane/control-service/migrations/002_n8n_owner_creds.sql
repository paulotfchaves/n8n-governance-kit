-- 002_n8n_owner_creds.sql — credenciais do owner n8n (login da UI) p/ exibir na tela final.
-- O leigo precisa logar no n8n caso queira; recomendamos trocar a senha depois.
ALTER TABLE provisions ADD COLUMN IF NOT EXISTS n8n_owner_email    TEXT;
ALTER TABLE provisions ADD COLUMN IF NOT EXISTS n8n_owner_password TEXT;
