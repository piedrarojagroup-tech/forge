import fs from 'node:fs/promises';
import { resolveOutput } from './scope.mjs';

export async function loadCard(filename, workspace) {
  const card = JSON.parse(await fs.readFile(filename, 'utf8'));
  if (card.schema_version !== 1 || !/^CARD-[0-9]+$/.test(card.card_id) || !Number.isSafeInteger(card.revision) || card.revision < 1) throw new Error('Invalid card identity');
  if (typeof card.intent !== 'string' || !card.intent.trim() || !Array.isArray(card.allowed_outputs) || !card.allowed_outputs.length) throw new Error('Invalid card content');
  for (const output of card.allowed_outputs) await resolveOutput(workspace, output);
  if (!Array.isArray(card.input_versions) || !card.input_versions.length || !card.input_versions.every(input => typeof input.id === 'string' && input.id.trim() && Number.isSafeInteger(input.revision) && input.revision > 0) || new Set(card.input_versions.map(input => input.id)).size !== card.input_versions.length || !Array.isArray(card.acceptance) || !card.acceptance.length || !card.acceptance.every(item => typeof item === 'string' && item.trim()) || !Array.isArray(card.options) || !card.options.length || !card.options.every(item => typeof item === 'string' && item.trim())) throw new Error('Invalid dependencies, options or acceptance');
  return card;
}

export function requireApproval(card, expectedRevision) {
  if (card.status !== 'approved' || !card.options?.includes(card.approved_option) || typeof card.approval?.by !== 'string' || !card.approval.by.trim() || card.approval?.revision !== card.revision || card.revision !== expectedRevision) {
    throw new Error('Card requires current human approval');
  }
}
