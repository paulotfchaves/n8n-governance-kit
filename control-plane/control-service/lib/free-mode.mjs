// free-mode.mjs — free mode: no purchase gate, no limits (infrastructure runs on the user's own
// Railway account). REQUIRE_PURCHASE=1 restores the buyer gate (used only by the author's paid instance).
export function isFreeMode() {
  return process.env.REQUIRE_PURCHASE !== '1';
}
