# CSANGSTORE - deploy

## Local
npm start
http://localhost:3000

## Render
1. Push this folder to GitHub.
2. Render -> New -> Web Service -> select the repository.
3. Runtime: Node.
4. Build command: npm install
5. Start command: npm start
6. Health check: /health

The included render.yaml can be used as a Blueprint.

## Important database note
The current app stores data in db.json. On a free/ephemeral host, changes can be lost after a restart/redeploy. For production, move users/orders/balances/topups to PostgreSQL or another persistent database.

## Netlify
Do not deploy this folder directly as a Netlify-only app if you need login, balance, orders and admin APIs. The current server.js is the backend. Netlify can host the frontend, but the API must run separately (or be converted to Netlify Functions).
