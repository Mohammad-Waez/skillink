export interface SettingRule {
  type: 'int' | 'number';
  min: number;
  max?: number;
}

export const SETTING_RULES: Record<string, SettingRule> = {
  WELCOME_GIFT_HOURS: { type: 'int', min: 0, max: 100 },
  REQUEST_REPLY_DAYS: { type: 'int', min: 1, max: 30 },
  AUTO_CONFIRM_DAYS: { type: 'int', min: 1, max: 30 },
  DISPUTE_REPLY_DAYS: { type: 'int', min: 1, max: 30 },
  PREMIUM_DAYS: { type: 'int', min: 1, max: 365 },
  PREMIUM_PRICE: { type: 'number', min: 0 },
  HOUR_PRICE: { type: 'number', min: 0 },
  COMPANY_PACKAGE_PRICE: { type: 'number', min: 0 },
  COMPANY_MAX_EMPLOYEES: { type: 'int', min: 1, max: 1000 },
  COMPANY_MONTHLY_HOURS: { type: 'int', min: 0, max: 100 },
  TRUSTED_MIN_AGREEMENTS: { type: 'int', min: 1 },
  TRUSTED_MIN_AVG: { type: 'number', min: 1, max: 5 },
  EXPERT_MIN_HOURS: { type: 'int', min: 1 },
  EXPERT_MIN_AVG: { type: 'number', min: 1, max: 5 },
  // مؤجلة مع الورش
  WORKSHOP_COMMISSION_PERCENT: { type: 'number', min: 0, max: 100 },
  WORKSHOP_WITHDRAW_HOURS_BEFORE: { type: 'int', min: 0, max: 720 },
};