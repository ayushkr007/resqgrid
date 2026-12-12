import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { AppError, ConflictError, PHASE, PROFILE_KEY, RateLimitError } from '@resqgrid/contracts';
import type { Config } from '../config';

/** One guidance card drafted by AI, in both languages. Stored as two rows (en + or). */
export const DraftItem = z.object({
  phase: z.enum(PHASE),
  profileKey: z.enum(PROFILE_KEY),
  titleEn: z.string().min(1).max(80),
  bodyEn: z.string().min(1).max(300),
  titleOr: z.string().min(1).max(200),
  bodyOr: z.string().min(1).max(600),
});
export const DraftSchema = z.object({ items: z.array(DraftItem).min(3).max(8) });
export type DraftRow = z.infer<typeof DraftItem>;

/** What the drafter is told about the alert. Only official alert fields; no personal data. */
export interface DraftInput {
  title: string;
  titleOr: string;
  severity: string;
  originalText: string;
  issuedAt: string;
  expiresAt: string;
  villages: string[];
}

/** Injected into the app so tests use a fake and never call the network. */
export interface GuidanceDrafter {
  draft(input: DraftInput): Promise<DraftRow[]>;
}

export const DEFAULT_AI_MODEL = 'claude-opus-5-5';

/** Stable (cache-friendly) system prompt: nothing request-specific belongs here. */
export const DRAFT_SYSTEM_PROMPT = `You write short, calm, actionable cyclone-preparedness guidance for villagers in coastal Odisha, India.

Base every item ONLY on the official warning text you are given. Do not add facts that are not in it: no new times, places, numbers, wind speeds, shelter names or phone numbers. If the warning does not say something, leave it out.

Write for a farmer or a fisher reading on a basic phone:
- simple, everyday words; no jargon
- one clear action per item, starting with what to do
- English title under 80 characters, English body under 300 characters
- the Odia title and body say the same thing in natural Odia (Odia script), not a word-for-word translation

If the warning says SIMULATED or DRILL, say in the general item that this is a drill.

Cover the "general" profile first (everyone), then only the groups this warning matters for, from: fisherfolk, farmer, elderly, disability, pregnant, children. Use phase "before" for preparation steps; use "during" or "after" only if the warning gives a reason to.

A district officer reviews and edits every item before anyone sees it. Return between 3 and 8 items.`;

function userMessage(input: DraftInput): string {
  return [
    'Official warning to turn into guidance:',
    `Title: ${input.title}`,
    `Title (Odia): ${input.titleOr}`,
    `Severity: ${input.severity}`,
    `Issued: ${input.issuedAt}`,
    `Valid until: ${input.expiresAt}`,
    `Target villages: ${input.villages.join(', ')}`,
    '',
    'Warning text:',
    input.originalText,
  ].join('\n');
}

/** The real drafter: Claude via the official Anthropic TypeScript SDK. */
export function createAnthropicDrafter(cfg: Config, injected?: Anthropic): GuidanceDrafter {
  // apiKey undefined → the SDK resolves ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN / an `ant auth login` profile.
  // `injected` is only for tests (a fake client); the app never passes it. The client is created on the
  // first draft, so a missing key cannot stop the API from starting.
  let client: Anthropic | undefined = injected;
  const getClient = () => (client ??= new Anthropic({ apiKey: cfg.AI_API_KEY || undefined, timeout: 60_000, maxRetries: 1 }));
  const model = cfg.AI_MODEL || DEFAULT_AI_MODEL;

  return {
    async draft(input) {
      const response = await getClient().beta.messages.parse({
        model,
        max_tokens: 16000,
        // Server-side refusal fallback: if this model declines, the API retries on its default fallback model.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'medium', format: betaZodOutputFormat(DraftSchema) },
        system: DRAFT_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userMessage(input) }],
      });
      if (response.stop_reason === 'refusal') {
        throw new ConflictError('AI declined this request; write the guidance by hand.');
      }
      if (!response.parsed_output) {
        throw new AppError('SERVER', 'AI returned no usable draft');
      }
      return response.parsed_output.items;
    },
  };
}

/** Turns SDK failures into the app's error envelope. Typed classes only; never message matching. */
export function mapAiError(e: unknown): unknown {
  if (e instanceof AppError) return e;
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
    return new ConflictError('AI key missing or invalid');
  }
  if (e instanceof Anthropic.RateLimitError) {
    return new RateLimitError('AI service is busy. Try again in a minute.', 60);
  }
  if (e instanceof Anthropic.APIConnectionError) {
    // Includes APIConnectionTimeoutError.
    return new AppError('SERVER', 'AI service unreachable — use pre-written guidance');
  }
  if (e instanceof Anthropic.CredentialsError) {
    return new ConflictError('AI key missing or invalid');
  }
  if (e instanceof Anthropic.APIError) {
    return new AppError('SERVER', 'AI service error — use pre-written guidance');
  }
  return e;
}
