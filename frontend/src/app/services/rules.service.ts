import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../api-config';

import type { Rule, RulesResponse, RuleRequest } from '../models/rules.models';

export type { Rule, RulesResponse, RuleRequest } from '../models/rules.models';

/** Connects the Rules components to the authenticated Rust API. */
@Injectable({ providedIn: 'root' })
export class RulesService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/rules`;
  private readonly options = { withCredentials: true };

  /** Fetch rules, optionally filtered by account or enabled status. */
  getRules(accountId?: string, enabled?: boolean): Observable<RulesResponse> {
    let params = new HttpParams();

    if (accountId !== undefined) {
      params = params.set('account_id', accountId);
    }

    if (enabled !== undefined) {
      params = params.set('enabled', enabled);
    }

    return this.http.get<RulesResponse>(this.baseUrl, {
      ...this.options,
      params,
    });
  }

  /** Fetch an individual rule. */
  getRule(id: number): Observable<Rule> {
    return this.http.get<Rule>(`${this.baseUrl}/${id}`, this.options);
  }

  /** Create a rule. The API returns HTTP 201 without a body. */
  createRule(request: RuleRequest): Observable<void> {
    return this.http.post<void>(this.baseUrl, request, this.options);
  }

  /** Replace an existing rule. */
  updateRule(id: number, request: RuleRequest): Observable<Rule> {
    return this.http.put<Rule>(`${this.baseUrl}/${id}`, request, this.options);
  }

  /** Permanently delete a rule. */
  deleteRule(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`, this.options);
  }
}
