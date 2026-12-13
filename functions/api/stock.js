/* GET /api/stock — stock atual para o cliente mostrar disponibilidade.
   Lê do KV (binding STOCK_KV, chave "stock"); sem KV devolve o stock do
   catálogo do servidor. Só quantidades por id, nenhum dado sensível. */
import { getStock } from "../_shared/stock.js";

export function createStockHandler() {
  return async function onRequestGet({ env }) {
    const stock = await getStock(env?.STOCK_KV);
    return new Response(JSON.stringify({ stock }), {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  };
}

export const onRequestGet = createStockHandler();
