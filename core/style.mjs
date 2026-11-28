import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';

export function validateStyle(profile) {
  if (profile.schema_version !== 1 || !/^STYLE-\d+$/.test(profile.style_id) || !Number.isInteger(profile.revision) || profile.revision < 1) throw new Error('Invalid style profile identity');
  if (!profile.name?.trim() || !profile.intent?.trim() || !Array.isArray(profile.pillars) || !profile.pillars.length || !Array.isArray(profile.palette) || profile.palette.some(color => !/^#[0-9a-fA-F]{6}$/.test(color))) throw new Error('Invalid style profile content');
  if (!['candidate', 'approved'].includes(profile.status) || !Array.isArray(profile.references)) throw new Error('Invalid style profile state');
  return profile;
}

export async function loadStyle(filename) { return validateStyle(JSON.parse(await fs.readFile(filename, 'utf8'))); }

export function forwardPreview(profile, creativeIntent) {
  validateStyle(profile);
  if (!creativeIntent?.trim()) throw new Error('A creative intent is required');
  return {
    status: 'proposal_only',
    style_ref: { id: profile.style_id, revision: profile.revision, status: profile.status },
    creative_intent: creativeIntent,
    impact_preview: [
      { role: 'art', question: 'Which silhouette, material and palette choices express the intent?' },
      { role: 'game_design', question: 'What player action or consequence makes the intent useful?' },
      { role: 'production', question: 'Which assets, implementation steps and dependencies are required?' },
      { role: 'qa', question: 'What real artifact or playtest would prove it works?' }
    ],
    next_action: 'Review alternatives and approve a scoped production card before execution'
  };
}

export async function reverseManifest(profile, manifestFile) {
  validateStyle(profile);
  const bytes = await fs.readFile(manifestFile);
  const manifest = JSON.parse(bytes.toString('utf8'));
  return {
    mode: 'independent_reverse_audit',
    source_artifact_sha256: createHash('sha256').update(bytes).digest('hex'),
    observed_from_artifact: { asset_id: manifest.asset_id || null, states: manifest.states || [], style_ref: manifest.style_ref || null },
    declared_style_match: manifest.style_ref?.id === profile.style_id && manifest.style_ref?.revision === profile.revision,
    visual_style_verified: false,
    unresolved: ['No visual artifact or human visual review has been supplied', 'A manifest cannot prove palette, silhouette, lighting or gameplay quality'],
    proposed_feedback: 'Attach a real render or build capture, then compare it to the style profile without overwriting the source profile.'
  };
}
