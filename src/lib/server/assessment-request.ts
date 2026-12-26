import { DATA_VERSION, validateCompleteAnswers } from '../question-bank';
import { validateCompleteAnswers as validateLegacy } from '../legacy-questions';
import { bankVersion, draftVersion } from './assessments';
import { errorResponse } from './http';

// A missing version means an already open v2 form. Never infer the bank
// from the answer count: both generations have 40 positions.
export function readAssessment(body: unknown, operation: 'create' | 'update' | 'submit', pathId?: string) {
  const invalid = () => ({ error: errorResponse('Invalid assessment request.', 400, 'invalid_request') });
  if (!body || typeof body !== 'object' || Array.isArray(body)) return invalid();
  const input = body as Record<string, unknown>;
  const version = bankVersion(input.dataVersion);
  const draftId = operation === 'update' ? pathId : input.draftId;
  if ((operation === 'create' && draftId !== undefined) ||
      (operation === 'update' && input.draftId !== undefined && input.draftId !== pathId) ||
      (draftId !== undefined && (typeof draftId !== 'string' || !draftId.trim()))) return invalid();
  if (!version || (draftId !== undefined && draftVersion(draftId) !== version)) {
    return { error: errorResponse('Question versions do not match. Reopen the original test.', 409, 'assessment_version_mismatch') };
  }
  const answers = input.answers;
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return invalid();
  if (operation === 'submit') {
    const checked = (version === DATA_VERSION ? validateCompleteAnswers : validateLegacy)(answers);
    if (!checked.valid) return { error: errorResponse(checked.errors.join('; '), 400, 'invalid_answers') };
    return { answers: checked.answers, version, draftId };
  }
  if (Object.entries(answers).some(([key, value]) =>
    !/^([1-9]|[1-3][0-9]|40)$/.test(key) || !Number.isInteger(value) || value < 1 || value > 5)) {
    return { error: errorResponse('Invalid draft answers.', 400, 'invalid_answers') };
  }
  return { answers: answers as Record<number, number>, version, draftId };
}
