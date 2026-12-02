import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Rule, RuleRequest, RulesService } from './rules.service';

import { API_BASE_URL } from '../api-config';

/**
 * Unit tests for the RulesService.
 *
 * These tests use a simulated HTTP backend to verify that
 * Angular communicates correctly with the Rust Rules API.
 *
 * No real network requests or database modifications occur.
 */
describe('RulesService', () => {
  let service: RulesService;
  let httpMock: HttpTestingController;

  // Use the application's shared API configuration rather
  // than duplicating the backend URL in the tests.
  const baseUrl = `${API_BASE_URL}/rules`;

  // Example rule matching the Rust RuleResponse structure.
  const mockRule: Rule = {
    id: 1,
    description: 'Avoid spending more than $100 on restaurants.',
    account_ids: ['account-123'],
    enabled: true,
    created_at: '2026-12-01T12:00:00Z',
  };

  /**
   * Configure a fresh service and simulated HTTP backend
   * before each test to keep tests independent.
   */
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [RulesService, provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(RulesService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  /**
   * Ensure every outgoing HTTP request was handled.
   * Unexpected or unfinished requests cause the test to fail.
   */
  afterEach(() => {
    httpMock.verify();
  });

  // --------------------------------------------------
  // Retrieve rules
  // --------------------------------------------------

  /**
   * Verify that retrieving all rules uses an authenticated
   * GET request without unnecessary query parameters.
   */
  it('should retrieve all rules', () => {
    let receivedRules: Rule[] = [];

    service.getRules().subscribe((response) => {
      receivedRules = response.rules;
    });

    const req = httpMock.expectOne(baseUrl);

    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.params.has('account_id')).toBe(false);
    expect(req.request.params.has('enabled')).toBe(false);

    // Simulate a successful response from Rust.
    req.flush({ rules: [mockRule] });

    expect(receivedRules).toEqual([mockRule]);
  });

  /**
   * Verify that an empty response is handled correctly
   * when the user has not created any rules.
   */
  it('should handle an empty rules list', () => {
    let receivedRules: Rule[] | undefined;

    service.getRules().subscribe((response) => {
      receivedRules = response.rules;
    });

    const req = httpMock.expectOne(baseUrl);

    req.flush({ rules: [] });

    expect(receivedRules).toEqual([]);
  });

  // --------------------------------------------------
  // Query parameter filtering
  // --------------------------------------------------

  /**
   * Verify that a rule list can be filtered by a specific
   * Plaid account ID.
   */
  it('should filter rules by account ID', () => {
    service.getRules('account-123').subscribe();

    const req = httpMock.expectOne(`${baseUrl}?account_id=account-123`);

    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.params.get('account_id')).toBe('account-123');
    expect(req.request.params.has('enabled')).toBe(false);

    req.flush({ rules: [mockRule] });
  });

  /**
   * Verify that the enabled=true filter is passed to Rust.
   */
  it('should filter enabled rules', () => {
    service.getRules(undefined, true).subscribe();

    const req = httpMock.expectOne(`${baseUrl}?enabled=true`);

    expect(req.request.params.get('enabled')).toBe('true');
    expect(req.request.withCredentials).toBe(true);

    req.flush({ rules: [mockRule] });
  });

  /**
   * Verify that false is treated as a valid filter rather
   * than an absent value.
   *
   * This catches an important edge case where a truthiness
   * check could accidentally omit enabled=false.
   */
  it('should filter disabled rules', () => {
    service.getRules(undefined, false).subscribe();

    const req = httpMock.expectOne(`${baseUrl}?enabled=false`);

    expect(req.request.params.get('enabled')).toBe('false');
    expect(req.request.withCredentials).toBe(true);

    req.flush({
      rules: [{ ...mockRule, enabled: false }],
    });
  });

  /**
   * Verify that both optional filters can be used together.
   */
  it('should support account and enabled filters together', () => {
    service.getRules('account-123', false).subscribe();

    const req = httpMock.expectOne(`${baseUrl}?account_id=account-123&enabled=false`);

    expect(req.request.params.get('account_id')).toBe('account-123');
    expect(req.request.params.get('enabled')).toBe('false');
    expect(req.request.withCredentials).toBe(true);

    req.flush({ rules: [] });
  });

  // --------------------------------------------------
  // Retrieve an individual rule
  // --------------------------------------------------

  /**
   * Verify that retrieving one rule includes its database
   * ID in the endpoint URL.
   */
  it('should retrieve a rule by ID', () => {
    let receivedRule: Rule | undefined;

    service.getRule(1).subscribe((rule) => {
      receivedRule = rule;
    });

    const req = httpMock.expectOne(`${baseUrl}/1`);

    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);

    req.flush(mockRule);

    expect(receivedRule).toEqual(mockRule);
  });

  // --------------------------------------------------
  // Rule creation
  // --------------------------------------------------

  /**
   * Verify that a rule applying to all accounts is created
   * using an empty account_ids array.
   *
   * The backend interprets this array as all current and
   * future connected financial accounts.
   */
  it('should create a rule for all accounts', () => {
    const request: RuleRequest = {
      description: 'Avoid unnecessary purchases.',
      account_ids: [],
      enabled: true,
    };

    let completed = false;

    service.createRule(request).subscribe({
      complete: () => {
        completed = true;
      },
    });

    const req = httpMock.expectOne(baseUrl);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);
    expect(req.request.withCredentials).toBe(true);

    // Rust returns HTTP 201 with no response body.
    req.flush(null, {
      status: 201,
      statusText: 'Created',
    });

    expect(completed).toBe(true);
  });

  /**
   * Verify that rule creation preserves every explicitly
   * selected account ID in the request body.
   */
  it('should create a rule for multiple specific accounts', () => {
    const request: RuleRequest = {
      description: 'Avoid unnecessary transportation expenses.',
      account_ids: ['account-123', 'account-456'],
      enabled: true,
    };

    service.createRule(request).subscribe();

    const req = httpMock.expectOne(baseUrl);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);
    expect(req.request.withCredentials).toBe(true);

    req.flush(null, {
      status: 201,
      statusText: 'Created',
    });
  });

  // --------------------------------------------------
  // Rule updates
  // --------------------------------------------------

  /**
   * Verify that updating a rule submits its description,
   * complete account scope, and activation status.
   *
   * The Rust PUT endpoint replaces rule information rather
   * than applying a partial update.
   */
  it('should update an existing rule', () => {
    const request: RuleRequest = {
      description: 'Avoid spending more than $200 on restaurants.',
      account_ids: ['account-456'],
      enabled: true,
    };

    const updatedRule: Rule = {
      ...mockRule,
      ...request,
      enabled: true,
    };

    let receivedRule: Rule | undefined;

    service.updateRule(1, request).subscribe((rule) => {
      receivedRule = rule;
    });

    const req = httpMock.expectOne(`${baseUrl}/1`);

    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(request);
    expect(req.request.withCredentials).toBe(true);

    req.flush(updatedRule);

    expect(receivedRule).toEqual(updatedRule);
  });

  /**
   * Verify that disabling a rule preserves its description
   * and targeted accounts.
   */
  it('should disable a rule without changing its scope', () => {
    const request: RuleRequest = {
      description: mockRule.description,
      account_ids: mockRule.account_ids,
      enabled: false,
    };

    service.updateRule(mockRule.id, request).subscribe();

    const req = httpMock.expectOne(`${baseUrl}/1`);

    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(request);
    expect(req.request.withCredentials).toBe(true);

    req.flush({
      ...mockRule,
      enabled: false,
    });
  });

  // --------------------------------------------------
  // Rule deletion
  // --------------------------------------------------

  /**
   * Verify that deleting a rule sends an authenticated
   * DELETE request to the correct endpoint.
   */
  it('should delete a rule by ID', () => {
    let completed = false;

    service.deleteRule(1).subscribe({
      complete: () => {
        completed = true;
      },
    });

    const req = httpMock.expectOne(`${baseUrl}/1`);

    expect(req.request.method).toBe('DELETE');
    expect(req.request.withCredentials).toBe(true);

    // Rust returns HTTP 204 after successful deletion.
    req.flush(null, {
      status: 204,
      statusText: 'No Content',
    });

    expect(completed).toBe(true);
  });

  // --------------------------------------------------
  // Error handling
  // --------------------------------------------------

  /**
   * Verify that backend errors propagate to the component.
   *
   * The service should not silently swallow errors because
   * the component is responsible for displaying feedback.
   */
  it('should propagate backend errors', () => {
    let receivedStatus: number | undefined;

    service.getRules().subscribe({
      error: (error) => {
        receivedStatus = error.status;
      },
    });

    const req = httpMock.expectOne(baseUrl);

    req.flush(null, {
      status: 500,
      statusText: 'Internal Server Error',
    });

    expect(receivedStatus).toBe(500);
  });
});
