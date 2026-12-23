import { AMOUNT_CEILING } from '@bagheera/money';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateTimeZoneDto } from '../members/dto/update-time-zone.dto.js';
import {
  AccountNameField,
  AmountField,
  BankLogoField,
  BankNameField,
  EmailField,
  IsOnOrAfter,
  NoNul,
  NotesField,
  ReportTitleField,
  SecretField,
  SignedAmountField,
  TagSelectionField,
  TagsField,
  ThirdPartyField,
  UniqueWithin,
  ValueDateField,
} from './dto-fields.js';

class EmailFieldHost {
  @EmailField() value!: string;
}
class SecretFieldHost {
  @SecretField() value!: string;
}
class ThirdPartyFieldHost {
  @ThirdPartyField() value!: string;
}
class AccountNameFieldHost {
  @AccountNameField() value!: string;
}
class ReportTitleFieldHost {
  @ReportTitleField() value!: string;
}
class BankNameFieldHost {
  @BankNameField() value!: string;
}
class BankLogoFieldHost {
  @BankLogoField() value?: string | null;
}
class NotesFieldHost {
  @NotesField() value?: string;
}
class TagsFieldHost {
  @TagsField() value?: unknown;
}
class TagSelectionFieldHost {
  @TagSelectionField() value?: unknown;
}
class NoNulHost {
  @NoNul() value!: string;
}
class AmountFieldHost {
  @AmountField() value!: number;
}
class SignedAmountFieldHost {
  @SignedAmountField() value!: number;
}
class ValueDateFieldHost {
  @ValueDateField() valueDate!: string;
}
class UniqueWithinHost {
  @UniqueWithin(3) value!: unknown;
}
class UniqueWithinByLineHost {
  @UniqueWithin(3, (item: { line: number }) => item.line) value!: unknown;
}
class IsOnOrAfterHost {
  start!: string;
  @IsOnOrAfter('start') end!: string;
}

describe('EmailField', () => {
  it('accepts a valid email under the column width', async () => {
    const dto = plainToInstance(EmailFieldHost, { value: 'a@b.com' });
    expect(await validate(dto)).toEqual([]);
  });

  it('rejects a non-email string', async () => {
    const dto = plainToInstance(EmailFieldHost, { value: 'not-an-email' });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('isEmail');
  });

  it('rejects an email longer than 128 characters', async () => {
    const local = 'a'.repeat(150);
    const dto = plainToInstance(EmailFieldHost, { value: `${local}@b.com` });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('maxLength');
  });
});

describe('SecretField', () => {
  it('accepts a non-empty string with no minimum length', async () => {
    const dto = plainToInstance(SecretFieldHost, { value: 'x' });
    expect(await validate(dto)).toEqual([]);
  });

  it('rejects an empty string', async () => {
    const dto = plainToInstance(SecretFieldHost, { value: '' });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('isNotEmpty');
  });

  it('rejects a string longer than 4096 characters', async () => {
    const dto = plainToInstance(SecretFieldHost, { value: 'x'.repeat(4097) });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('maxLength');
  });
});

describe('ThirdPartyField (boundedName, 64 chars)', () => {
  it('rejects an empty string', async () => {
    const dto = plainToInstance(ThirdPartyFieldHost, { value: '' });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('minLength');
  });

  it('accepts a name up to 64 characters', async () => {
    const dto = plainToInstance(ThirdPartyFieldHost, { value: 'x'.repeat(64) });
    expect(await validate(dto)).toEqual([]);
  });

  it('rejects a name longer than 64 characters', async () => {
    const dto = plainToInstance(ThirdPartyFieldHost, { value: 'x'.repeat(65) });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('maxLength');
  });
});

describe('AccountNameField and ReportTitleField (same boundedName shape, 64 chars)', () => {
  it('AccountNameField rejects a name longer than 64 characters', async () => {
    const dto = plainToInstance(AccountNameFieldHost, {
      value: 'x'.repeat(65),
    });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('maxLength');
  });

  it('ReportTitleField rejects a name longer than 64 characters', async () => {
    const dto = plainToInstance(ReportTitleFieldHost, {
      value: 'x'.repeat(65),
    });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('maxLength');
  });
});

describe('BankNameField (boundedName, narrower 32-char cap)', () => {
  it('accepts a name up to 32 characters', async () => {
    const dto = plainToInstance(BankNameFieldHost, { value: 'x'.repeat(32) });
    expect(await validate(dto)).toEqual([]);
  });

  it('rejects a name of 33 characters, even though ThirdPartyField would accept it', async () => {
    const dto = plainToInstance(BankNameFieldHost, { value: 'x'.repeat(33) });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('maxLength');
  });
});

describe('BankLogoField', () => {
  const logo = `data:image/png;base64,${btoa('\x89PNG\r\n\x1a\n')}`;

  it.each([undefined, null, logo])('accepts %s', async (value) => {
    expect(await validate(plainToInstance(BankLogoFieldHost, { value }))).toEqual([]);
  });

  it.each(['', 'https://example.com/logo.png', 'data:image/png;base64,!!', 42])(
    'rejects %s',
    async (value) => {
      const errors = await validate(plainToInstance(BankLogoFieldHost, { value }));
      expect(errors[0]?.constraints).toHaveProperty('isBankLogo');
    },
  );
});

describe('NotesField', () => {
  it('is optional — undefined passes', async () => {
    const dto = plainToInstance(NotesFieldHost, {});
    expect(await validate(dto)).toEqual([]);
  });

  it('accepts a note within 4096 characters', async () => {
    const dto = plainToInstance(NotesFieldHost, { value: 'x'.repeat(4096) });
    expect(await validate(dto)).toEqual([]);
  });

  it('rejects a note longer than 4096 characters', async () => {
    const dto = plainToInstance(NotesFieldHost, { value: 'x'.repeat(4097) });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('maxLength');
  });
});

describe('TagsField', () => {
  it('is optional — undefined passes', async () => {
    expect(await validate(plainToInstance(TagsFieldHost, {}))).toEqual([]);
  });

  it('trims, drops empty tags and keeps the first spelling of a case-insensitive duplicate', async () => {
    const dto = plainToInstance(TagsFieldHost, {
      value: [' Summer 2026 ', '', '  ', 'summer 2026', 'Work'],
    });
    expect(dto.value).toEqual(['Summer 2026', 'Work']);
    expect(await validate(dto)).toEqual([]);
  });

  it('rejects a tag longer than 50 characters', async () => {
    const errors = await validate(plainToInstance(TagsFieldHost, { value: ['x'.repeat(51)] }));
    expect(errors[0]?.constraints).toHaveProperty('maxLength');
  });

  it('rejects more than 10 tags', async () => {
    const value = Array.from({ length: 11 }, (_, i) => `tag ${i}`);
    const errors = await validate(plainToInstance(TagsFieldHost, { value }));
    expect(errors[0]?.constraints).toHaveProperty('arrayMaxSize');
  });

  it('rejects a non-string tag, left untouched by the normalization', async () => {
    const errors = await validate(plainToInstance(TagsFieldHost, { value: ['ok', 42] }));
    expect(errors[0]?.constraints).toHaveProperty('isString');
  });

  it('rejects a non-array', async () => {
    const errors = await validate(plainToInstance(TagsFieldHost, { value: 'ok' }));
    expect(errors[0]?.constraints).toHaveProperty('isArray');
  });

  it('rejects a tag containing a NUL character', async () => {
    const errors = await validate(plainToInstance(TagsFieldHost, { value: ['a\u0000b'] }));
    expect(errors[0]?.constraints).toHaveProperty('noNul');
  });
});

describe('TagSelectionField', () => {
  it('accepts an empty selection, as no filter', async () => {
    expect(await validate(plainToInstance(TagSelectionFieldHost, { value: [] }))).toEqual([]);
  });

  it('normalizes like TagsField', () => {
    const dto = plainToInstance(TagSelectionFieldHost, { value: [' Kitchen ', 'KITCHEN'] });
    expect(dto.value).toEqual(['Kitchen']);
  });

  it('accepts up to 100 tags and rejects more', async () => {
    const withTags = (count: number) =>
      plainToInstance(TagSelectionFieldHost, {
        value: Array.from({ length: count }, (_, i) => `tag ${i}`),
      });
    expect(await validate(withTags(100))).toEqual([]);
    const errors = await validate(withTags(101));
    expect(errors[0]?.constraints).toHaveProperty('arrayMaxSize');
  });

  it('rejects a tag longer than 50 characters', async () => {
    const errors = await validate(
      plainToInstance(TagSelectionFieldHost, { value: ['x'.repeat(51)] }),
    );
    expect(errors[0]?.constraints).toHaveProperty('maxLength');
  });
});

describe('NoNul', () => {
  it('accepts a string without NUL characters', async () => {
    const dto = plainToInstance(NoNulHost, { value: 'caf\u00e9 \n\t' });
    expect(await validate(dto)).toEqual([]);
  });

  it('rejects a string containing a NUL character', async () => {
    const dto = plainToInstance(NoNulHost, { value: 'a\u0000b' });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('noNul');
  });

  it('leaves a non-string to the type check', async () => {
    const dto = plainToInstance(NoNulHost, { value: 42 });
    expect(await validate(dto)).toEqual([]);
  });
});

describe('text fields refuse NUL characters', () => {
  it.each([
    ['ThirdPartyField', ThirdPartyFieldHost],
    ['AccountNameField', AccountNameFieldHost],
    ['ReportTitleField', ReportTitleFieldHost],
    ['BankNameField', BankNameFieldHost],
    ['NotesField', NotesFieldHost],
  ])('%s', async (_name, host) => {
    const errors = await validate(plainToInstance(host, { value: 'a\u0000b' }));
    expect(errors[0]?.constraints).toHaveProperty('noNul');
  });
});

describe('AmountField', () => {
  it('accepts a positive amount up to AMOUNT_CEILING', async () => {
    const dto = plainToInstance(AmountFieldHost, { value: AMOUNT_CEILING });
    expect(await validate(dto)).toEqual([]);
  });

  it('rejects an amount above AMOUNT_CEILING', async () => {
    const dto = plainToInstance(AmountFieldHost, { value: AMOUNT_CEILING + 1 });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('max');
  });

  it('accepts the smallest storable amount, one minor unit', async () => {
    const dto = plainToInstance(AmountFieldHost, { value: 0.0001 });
    expect(await validate(dto)).toEqual([]);
  });

  it('rejects an amount below one minor unit, which would be stored as 0', async () => {
    const dto = plainToInstance(AmountFieldHost, { value: 0.00001 });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toEqual({ min: 'value must not be less than 0.0001' });
  });

  it('rejects zero — the sign/magnitude comes from the amount, so it must be strictly positive', async () => {
    const dto = plainToInstance(AmountFieldHost, { value: 0 });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('min');
  });

  it('rejects a negative amount', async () => {
    const dto = plainToInstance(AmountFieldHost, { value: -5 });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('min');
  });
});

describe('SignedAmountField', () => {
  it.each([AMOUNT_CEILING, -AMOUNT_CEILING, 0, -25.5])('accepts %s', async (value) => {
    const dto = plainToInstance(SignedAmountFieldHost, { value });
    expect(await validate(dto)).toEqual([]);
  });

  it('rejects a balance above AMOUNT_CEILING', async () => {
    const dto = plainToInstance(SignedAmountFieldHost, { value: AMOUNT_CEILING + 1 });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('max');
  });

  it('rejects a balance below -AMOUNT_CEILING', async () => {
    const dto = plainToInstance(SignedAmountFieldHost, { value: -AMOUNT_CEILING - 1 });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('min');
  });

  it('rejects a non-finite value', async () => {
    const dto = plainToInstance(SignedAmountFieldHost, { value: Infinity });
    expect(await validate(dto)).not.toEqual([]);
  });
});

// The exact date rule is covered by packages/reference-data's index.spec.ts
// — this only pins the decorator's wiring and message.
describe('ValueDateField', () => {
  it('accepts a plain in-range date', async () => {
    const dto = plainToInstance(ValueDateFieldHost, { valueDate: '2026-01-01' });
    expect(await validate(dto)).toEqual([]);
  });

  it('rejects an out-of-range date, naming the field and the accepted range', async () => {
    const dto = plainToInstance(ValueDateFieldHost, { valueDate: '9999-12-31' });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toEqual({
      isValueDate: 'valueDate must be a YYYY-MM-DD date between 1900-01-01 and 2100-12-31',
    });
  });

  it('is required by default — a missing value fails', async () => {
    const dto = plainToInstance(ValueDateFieldHost, {});
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toHaveProperty('isValueDate');
  });
});

describe('IsOnOrAfter', () => {
  it('accepts an end on or after the related start', async () => {
    expect(
      await validate(plainToInstance(IsOnOrAfterHost, { start: '2026-01-01', end: '2026-02-01' })),
    ).toEqual([]);
    expect(
      await validate(plainToInstance(IsOnOrAfterHost, { start: '2026-01-01', end: '2026-01-01' })),
    ).toEqual([]);
  });

  it('rejects an end before the related start, naming both fields', async () => {
    const dto = plainToInstance(IsOnOrAfterHost, { start: '2026-02-01', end: '2026-01-31' });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toEqual({ isOnOrAfter: 'end must be on or after start' });
  });

  it('leaves a non-string pair alone — unrelated fields may validate it separately', async () => {
    const dto = plainToInstance(IsOnOrAfterHost, { end: '2026-01-01' });
    expect(await validate(dto)).toEqual([]);
  });
});

describe('TimeZoneField', () => {
  it('accepts an IANA time zone', async () => {
    const dto = plainToInstance(UpdateTimeZoneDto, { timeZone: 'Europe/Paris' });
    expect(await validate(dto)).toEqual([]);
  });

  it('rejects an unknown zone with its own message', async () => {
    const dto = plainToInstance(UpdateTimeZoneDto, { timeZone: 'Mars/Base' });
    const errors = await validate(dto);
    expect(errors[0]?.constraints).toEqual({
      isTimeZone: 'timeZone must be a valid IANA time zone',
    });
  });
});

describe('UniqueWithin', () => {
  const errorsOf = async (host: new () => object, value: unknown) =>
    (await validate(plainToInstance(host, { value })))[0]?.constraints;

  it('accepts distinct elements up to the limit', async () => {
    expect(await errorsOf(UniqueWithinHost, [])).toBeUndefined();
    expect(await errorsOf(UniqueWithinHost, [1, 2, 3])).toBeUndefined();
  });

  it('rejects a repeated element with the message of ArrayUnique', async () => {
    expect(await errorsOf(UniqueWithinHost, [1, 2, 1])).toEqual({
      uniqueWithin: "All value's elements must be unique",
    });
  });

  it('rejects an array longer than the limit, and anything but an array', async () => {
    expect(await errorsOf(UniqueWithinHost, [1, 2, 3, 4])).toHaveProperty('uniqueWithin');
    expect(await errorsOf(UniqueWithinHost, 'abc')).toHaveProperty('uniqueWithin');
    expect(await errorsOf(UniqueWithinHost, { length: 1 })).toHaveProperty('uniqueWithin');
  });

  it('compares the identifier of each element', async () => {
    expect(
      await errorsOf(UniqueWithinByLineHost, [
        { line: 1, other: 'a' },
        { line: 2, other: 'a' },
      ]),
    ).toBeUndefined();
    expect(
      await errorsOf(UniqueWithinByLineHost, [
        { line: 1, other: 'a' },
        { line: 1, other: 'b' },
      ]),
    ).toHaveProperty('uniqueWithin');
  });

  it('tolerates null elements, which count as one value', async () => {
    expect(await errorsOf(UniqueWithinByLineHost, [null, { line: 1 }])).toBeUndefined();
    expect(await errorsOf(UniqueWithinByLineHost, [null, null])).toHaveProperty('uniqueWithin');
  });

  it('checks the most elements in one pass', async () => {
    class LargeHost {
      @UniqueWithin(100_000) value!: unknown;
    }
    const started = performance.now();

    expect(
      await errorsOf(
        LargeHost,
        Array.from({ length: 100_000 }, (_, i) => i),
      ),
    ).toBeUndefined();

    expect(performance.now() - started).toBeLessThan(1000);
  });
});
