import { AMOUNT_CEILING, MONEY_SCALE } from '@bagheera/money';
import { FIELD_LIMITS, isBankLogo } from '@bagheera/reference-data';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  registerDecorator,
  ValidateBy,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';
import { isValidTimeZone } from './local-date.js';
import { SUPPORTED_LOCALES } from './locale.js';
import { isValueDate, MAX_VALUE_DATE, MIN_VALUE_DATE } from './value-date.js';

// Composed class-validator decorators for field shapes recurring across
// DTOs, so each cap lives in one place.

/** An email address field: `@IsEmail()`, capped to the `member.email` column width. */
export function EmailField(): PropertyDecorator {
  return function (target: object, propertyKey: string | symbol): void {
    IsEmail()(target, propertyKey);
    MaxLength(FIELD_LIMITS.EMAIL)(target, propertyKey);
  };
}

/**
 * A UI/email locale from SUPPORTED_LOCALES. Required; optional callers
 * stack `@IsOptional()` on top.
 */
export function LocaleField(): PropertyDecorator {
  return function (target: object, propertyKey: string | symbol): void {
    IsIn(SUPPORTED_LOCALES)(target, propertyKey);
  };
}

/** An IANA time zone name. Required; optional callers stack `@IsOptional()`. */
export function TimeZoneField(): PropertyDecorator {
  return ValidateBy({
    name: 'isTimeZone',
    validator: {
      validate: (value: unknown) => isValidTimeZone(value),
      defaultMessage: () => '$property must be a valid IANA time zone',
    },
  });
}

/**
 * A secret submitted to be verified (signup key, email-change key): only
 * its length is bounded.
 */
export function SecretField(): PropertyDecorator {
  return function (target: object, propertyKey: string | symbol): void {
    IsString()(target, propertyKey);
    IsNotEmpty()(target, propertyKey);
    MaxLength(4096)(target, propertyKey);
  };
}

/**
 * A string without NUL characters, which Postgres rejects in text values.
 * Stacks on `@IsString()`; a non-string is left to that check.
 */
export function NoNul(validationOptions?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'noNul',
      validator: {
        validate: (value: unknown) => typeof value !== 'string' || !value.includes('\u0000'),
        defaultMessage: () => '$property must not contain NUL characters',
      },
    },
    validationOptions,
  );
}

/** A required, non-empty string capped to `maxLength`. */
function boundedName(maxLength: number): PropertyDecorator {
  return function (target: object, propertyKey: string | symbol): void {
    IsString()(target, propertyKey);
    NoNul()(target, propertyKey);
    MinLength(1)(target, propertyKey);
    MaxLength(maxLength)(target, propertyKey);
  };
}

/** An account's display name: capped to the `account.name` column width. */
export function AccountNameField(): PropertyDecorator {
  return boundedName(FIELD_LIMITS.ACCOUNT_NAME);
}

/**
 * A third party's name, on an operation or scheduler: capped to the
 * `third_party` column width shared by both tables.
 */
export function ThirdPartyField(): PropertyDecorator {
  return boundedName(FIELD_LIMITS.THIRD_PARTY);
}

/** A report's title: capped to the `report.title` column width. */
export function ReportTitleField(): PropertyDecorator {
  return boundedName(FIELD_LIMITS.REPORT_TITLE);
}

/** A bank's display name: capped to the `bank.name` column width. */
export function BankNameField(): PropertyDecorator {
  return boundedName(FIELD_LIMITS.BANK_NAME);
}

/**
 * A bank's logo: a WebP or PNG data URI within `BANK_LOGO.MAX_BYTES`.
 * Optional, and `null` is accepted (it removes the logo).
 */
export function BankLogoField(): PropertyDecorator {
  return function (target: object, propertyKey: string | symbol): void {
    IsOptional()(target, propertyKey);
    ValidateBy({
      name: 'isBankLogo',
      validator: {
        validate: isBankLogo,
        defaultMessage: () => '$property must be a WebP or PNG data URI of at most 20 KB',
      },
    })(target, propertyKey);
  };
}

/** Free-text notes on an operation/scheduler; the column is unbounded `text`. */
export function NotesField(): PropertyDecorator {
  return function (target: object, propertyKey: string | symbol): void {
    IsOptional()(target, propertyKey);
    IsString()(target, propertyKey);
    NoNul()(target, propertyKey);
    MaxLength(FIELD_LIMITS.NOTES)(target, propertyKey);
  };
}

/**
 * Trims each tag, drops the empty ones and keeps the first spelling of tags
 * equal but for case. Anything but an array of strings is left to the
 * validators.
 */
export function normalizeTags(value: unknown): unknown {
  if (!Array.isArray(value) || !value.every((tag) => typeof tag === 'string')) return value;
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const tag of value.map((raw: string) => raw.trim())) {
    const key = tag.toLowerCase();
    if (tag === '' || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  return tags;
}

/** An operation's tags, normalized by normalizeTags. Optional. */
export function TagsField(): PropertyDecorator {
  return function (target: object, propertyKey: string | symbol): void {
    Transform(({ value }: { value: unknown }) => normalizeTags(value))(target, propertyKey);
    IsOptional()(target, propertyKey);
    IsArray()(target, propertyKey);
    ArrayMaxSize(FIELD_LIMITS.TAGS_PER_OPERATION)(target, propertyKey);
    IsString({ each: true })(target, propertyKey);
    NoNul({ each: true })(target, propertyKey);
    MaxLength(FIELD_LIMITS.TAG, { each: true })(target, propertyKey);
  };
}

/**
 * Tags picked as a filter (operation search, report), normalized by
 * normalizeTags. Optional; empty means no filter.
 */
export function TagSelectionField(): PropertyDecorator {
  return function (target: object, propertyKey: string | symbol): void {
    Transform(({ value }: { value: unknown }) => normalizeTags(value))(target, propertyKey);
    IsOptional()(target, propertyKey);
    IsArray()(target, propertyKey);
    ArrayMaxSize(FIELD_LIMITS.TAG_SELECTION)(target, propertyKey);
    IsString({ each: true })(target, propertyKey);
    NoNul({ each: true })(target, propertyKey);
    MaxLength(FIELD_LIMITS.TAG, { each: true })(target, propertyKey);
  };
}

/**
 * A monetary amount, always positive: the sign comes from the
 * operation/scheduler's `type`. At least one minor unit, since anything
 * smaller rounds to a stored 0 in `toMinorUnits()`. AMOUNT_CEILING is a
 * sanity ceiling keeping `toMinorUnits()` well clear of float precision
 * loss (Number.MAX_SAFE_INTEGER / MONEY_SCALE ≈ 900 billion).
 */
export function AmountField(): PropertyDecorator {
  return function (target: object, propertyKey: string | symbol): void {
    IsNumber()(target, propertyKey);
    Min(1 / MONEY_SCALE)(target, propertyKey);
    Max(AMOUNT_CEILING)(target, propertyKey);
  };
}

/**
 * A signed monetary amount (an account's opening balance: positive is a
 * credit, negative a debit), bounded by ±AMOUNT_CEILING like AmountField.
 */
export function SignedAmountField(): PropertyDecorator {
  return function (target: object, propertyKey: string | symbol): void {
    IsNumber()(target, propertyKey);
    Min(-AMOUNT_CEILING)(target, propertyKey);
    Max(AMOUNT_CEILING)(target, propertyKey);
  };
}

/**
 * A member-submitted date (value/limit dates, report range, search filter);
 * see @bagheera/reference-data's isValueDate for the rule. Required;
 * optional callers stack `@IsOptional()` on top.
 */
export function ValueDateField(): PropertyDecorator {
  return ValidateBy({
    name: 'isValueDate',
    validator: {
      validate: (value: unknown) => isValueDate(value),
      defaultMessage: () =>
        `$property must be a YYYY-MM-DD date between ${MIN_VALUE_DATE} and ${MAX_VALUE_DATE}`,
    },
  });
}

/**
 * The elements of an array, or the `identifier` of each, are distinct. Unlike
 * `@ArrayUnique`, which compares every pair even past `@ArrayMaxSize`, this
 * refuses an array longer than `limit` outright and checks the rest in one pass.
 */
export function UniqueWithin<T>(
  limit: number,
  identifier?: (item: T) => unknown,
): PropertyDecorator {
  return ValidateBy({
    name: 'uniqueWithin',
    constraints: [limit],
    validator: {
      validate: (value: unknown) => {
        if (!Array.isArray(value) || value.length > limit) return false;
        const keys = identifier
          ? (value as (T | null | undefined)[]).map((item) =>
              item == null ? item : identifier(item),
            )
          : value;
        return new Set(keys).size === keys.length;
      },
      defaultMessage: () => "All $property's elements must be unique",
    },
  });
}

/**
 * One ValueDateField must be on or after another on the same DTO (a
 * report's end date, a scheduler's stop date) — an inverted pair would
 * otherwise silently match/generate nothing. Both are 'YYYY-MM-DD', so
 * string order is chronological.
 */
export function IsOnOrAfter(property: string, validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string): void {
    registerDecorator({
      name: 'isOnOrAfter',
      target: object.constructor,
      propertyName,
      constraints: [property],
      options: validationOptions,
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          const [relatedPropertyName] = args.constraints as [string];
          const relatedValue = (args.object as Record<string, unknown>)[relatedPropertyName];
          if (typeof value !== 'string' || typeof relatedValue !== 'string') return true;
          return value >= relatedValue;
        },
        defaultMessage(args: ValidationArguments) {
          const [relatedPropertyName] = args.constraints as [string];
          return `${args.property} must be on or after ${relatedPropertyName}`;
        },
      },
    });
  };
}
