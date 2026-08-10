// free-mode.mjs — modo grátis: sem gate de compra, sem limite (infra fica na conta Railway do
// próprio usuário). REQUIRE_PURCHASE=1 restaura o gate de comprador (usado só pela instância paga
// do autor).
export function isFreeMode() {
  return process.env.REQUIRE_PURCHASE !== '1';
}
