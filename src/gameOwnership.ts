export const BEFORE_GAME_RELEASE_EVENT = 'cat-territory-before-game-release';
let owned = false;
export const hasGameOwnership = () => owned;
export function setGameOwnership(value: boolean) {
  owned = value;
}
