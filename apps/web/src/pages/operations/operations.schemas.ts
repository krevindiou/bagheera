import { AMOUNT_CEILING, MONEY_SCALE } from '@bagheera/money';
import { z } from 'zod';
import { ENTRY_TYPES, FIELD_LIMITS, isValueDate } from '@bagheera/reference-data';

const optionalId = z.preprocess(
  (value) => (value === '' || value === undefined || value === null ? undefined : value),
  z.string().uuid().optional(),
);

// A date inside the API's MIN_VALUE_DATE..MAX_VALUE_DATE range.
export const valueDateSchema = z.string().refine(isValueDate);

// Field rules mirror the API DTOs. An empty transfer account means
// "External account" (no mirror). The amount must be at least one minor
// unit, as anything smaller would be stored as 0.
export const operationSchema = z.object({
  type: z.enum(ENTRY_TYPES),
  thirdParty: z.string().trim().min(1).max(FIELD_LIMITS.THIRD_PARTY, 'tooLong'),
  amount: z.preprocess(
    (value) => (value === '' || value === undefined || value === null ? undefined : Number(value)),
    z
      .number()
      .min(1 / MONEY_SCALE)
      .max(AMOUNT_CEILING),
  ),
  categoryId: optionalId,
  paymentMethodId: z.string().uuid(),
  transferAccountId: optionalId,
  valueDate: valueDateSchema,
  notes: z.string().max(FIELD_LIMITS.NOTES).optional(),
  reconciled: z.boolean().optional(),
});
export type OperationForm = z.infer<typeof operationSchema>;

// Form state, not the validated payload: amount and payment method start
// `undefined`.
export type FormValues<T extends { amount: number; paymentMethodId: string }> = Omit<
  T,
  'amount' | 'paymentMethodId'
> & { amount: number | undefined; paymentMethodId: string | undefined };
export type OperationFormValues = FormValues<OperationForm>;

// The operation form's own fields on top of what it shares with the
// scheduler form: schedulers carry no tags.
export const taggedOperationSchema = operationSchema.extend({
  tags: z.array(z.string().max(FIELD_LIMITS.TAG)).max(FIELD_LIMITS.TAGS_PER_OPERATION),
});
export type TaggedOperationForm = z.infer<typeof taggedOperationSchema>;
export type TaggedOperationFormValues = FormValues<TaggedOperationForm>;
