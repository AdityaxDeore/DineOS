import { describe, expect, it } from 'vitest';
import {
  calculateOrderPricing,
  validateCustomizationSelections,
} from '@/services/orders/logic';

describe('Phase 3 — Server Order Pricing & Customization Snapshots', () => {
  it('computes integer paise totals with tax-exclusive GST and service charge', () => {
    const pricing = calculateOrderPricing(
      [
        {
          basePricePaise: 24900,
          customizations: [{ priceDeltaPaise: 10000 }],
          quantity: 2,
        },
        {
          basePricePaise: 4900,
          customizations: [],
          quantity: 1,
        },
      ],
      { taxRatePercent: 5, serviceChargePercent: 10, pricesIncludeTax: false },
      5000
    );

    // Subtotal = (24900+10000)*2 + 4900 = 69800 + 4900 = 74700
    // Taxable base = 74700 - 5000 = 69700
    // Tax 5% = 3485, Service 10% = 6970
    // Total = 69700 + 3485 + 6970 = 80155
    expect(pricing).toEqual({
      subtotalPaise: 74700,
      discountAmountPaise: 5000,
      taxAmountPaise: 3485,
      serviceChargePaise: 6970,
      totalAmountPaise: 80155,
    });
  });

  it('extracts included GST cleanly when pricesIncludeTax is enabled', () => {
    const pricing = calculateOrderPricing(
      [{ basePricePaise: 10500, customizations: [], quantity: 1 }],
      { taxRatePercent: 5, serviceChargePercent: 0, pricesIncludeTax: true },
      0
    );

    expect(pricing.subtotalPaise).toBe(10500);
    expect(pricing.taxAmountPaise).toBe(500);
    expect(pricing.totalAmountPaise).toBe(10500);
  });

  it('enforces required variants, maxSelections, and rejects unavailable/foreign options', () => {
    const options = [
      {
        id: 'opt-reg',
        groupName: 'Portion',
        optionType: 'VARIANT' as const,
        name: 'Regular',
        priceDeltaPaise: 0,
        isRequired: true,
        maxSelections: 1,
        isAvailable: true,
      },
      {
        id: 'opt-lg',
        groupName: 'Portion',
        optionType: 'VARIANT' as const,
        name: 'Large',
        priceDeltaPaise: 10000,
        isRequired: true,
        maxSelections: 1,
        isAvailable: true,
      },
      {
        id: 'opt-cheese',
        groupName: 'Toppings',
        optionType: 'ADDON' as const,
        name: 'Extra Paneer',
        priceDeltaPaise: 5000,
        isRequired: false,
        maxSelections: 1,
        isAvailable: true,
      },
      {
        id: 'opt-dip',
        groupName: 'Toppings',
        optionType: 'ADDON' as const,
        name: 'Mint Dip',
        priceDeltaPaise: 2000,
        isRequired: false,
        maxSelections: 1,
        isAvailable: true,
      },
      {
        id: 'opt-out',
        groupName: 'Toppings',
        optionType: 'ADDON' as const,
        name: 'Truffle Oil',
        priceDeltaPaise: 8000,
        isRequired: false,
        maxSelections: 1,
        isAvailable: false,
      },
    ];

    expect(validateCustomizationSelections(options, [])).toEqual({
      valid: false,
      reason: expect.stringContaining('Portion'),
    });

    expect(validateCustomizationSelections(options, ['opt-reg', 'opt-lg'])).toEqual({
      valid: false,
      reason: expect.stringContaining('at most 1'),
    });

    expect(
      validateCustomizationSelections(options, ['opt-reg', 'opt-cheese', 'opt-dip'])
    ).toEqual({
      valid: false,
      reason: expect.stringContaining('Toppings'),
    });

    expect(validateCustomizationSelections(options, ['opt-reg', 'opt-out'])).toEqual({
      valid: false,
      reason: expect.stringContaining('unavailable'),
    });

    expect(validateCustomizationSelections(options, ['opt-reg', 'foreign-id'])).toEqual({
      valid: false,
      reason: expect.stringContaining('do not belong'),
    });

    const validResult = validateCustomizationSelections(options, ['opt-lg', 'opt-cheese']);
    expect(validResult.valid).toBe(true);
    if (validResult.valid) {
      expect(validResult.snapshots).toEqual([
        {
          customizationId: 'opt-lg',
          groupName: 'Portion',
          optionType: 'VARIANT',
          name: 'Large',
          priceDeltaPaise: 10000,
        },
        {
          customizationId: 'opt-cheese',
          groupName: 'Toppings',
          optionType: 'ADDON',
          name: 'Extra Paneer',
          priceDeltaPaise: 5000,
        },
      ]);
    }
  });
});
