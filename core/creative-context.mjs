export function collaborationBrief(board, canvas) {
  if (!board?.boardId) throw new Error('Open the active board before preparing a handoff.');
  const roadmap = canvas?.forgeRoadmap;
  if (roadmap && roadmap.boardId !== board.boardId) throw new Error('Roadmap belongs to another board.');
  const currentStages = Object.entries(roadmap?.overrides || {}).filter(([, value]) => value.status === 'current')
    .map(([stage, value]) => ({stage, summary:value.summary, gap:value.gap, next:value.next}));
  return {boardId:board.boardId, threadId:board.threadId ?? board.boardId,
    surface:board.briefConfirmed ? 'native-free-canvas' : 'codex-chat',
    languagePreference:board.languagePreference, confirmedDecisions:{...board.answers},
    rejectedVisuals:[...(board.rejectedVisuals || [])], currentStages, discoveryStage:board.preparedStage,
    deliveryRule:'Use the same Codex conversation and its native free canvas. A product diagram or technical sample is supplementary. Verify the requested surface and current decisions before delivery.'};
}

// Produce the creative constraints for an actual render, or a UI-only diagram brief.
export function creativeContext(board, purpose, canvas) {
  if (!['product-diagram', 'game-art'].includes(purpose)) throw new Error('Unknown visual purpose.');
  if (!board?.boardId) throw new Error('Open the active board before preparing visuals.');
  const handoff = collaborationBrief(board, canvas);
  const decisions = handoff.confirmedDecisions;
  if (purpose === 'game-art' && (!board.briefConfirmed || ['direction','art','camera'].some(axis => !decisions[axis]))) {
    throw new Error('Game art requires the confirmed direction, art and camera from this board.');
  }
  return {boardId:board.boardId, purpose, collaborationBrief:handoff, rejectedVisuals:[...(board.rejectedVisuals || [])], languagePreference:board.languagePreference, decisions,
    renderInstructions:purpose === 'product-diagram'
      ? 'Draw a product interface or information diagram only. Label confirmed decisions verbatim. Use abstract geometry for layout. Exclude game concept imagery.'
      : 'Use the active board decisions and approved references. Keep examples, test fixtures and rejected images out of the visual direction.'};
}
