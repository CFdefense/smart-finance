/** A stored user-defined spending rule. */
export interface Rule {
  id: number;
  description: string;
  account_ids: string[];
  enabled: boolean;
  created_at: string;
}

/** Response returned when listing the user's rules. */
export interface RulesResponse {
  rules: Rule[];
}

/** Request to create or replace a rule. */
export interface RuleRequest {
  description: string;
  account_ids: string[];
  enabled?: boolean;
}
