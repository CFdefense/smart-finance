import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RulesPage } from './rules';
import { Rule, RulesService } from '../app/services/rules.service';
import { PlaidAccount, PlaidService } from '../app/services/plaid.service';

/**
 * Unit tests for the RulesPage component.
 *
 * These tests verify the behavior of the spending rules interface
 * without communicating with the real Rust backend or PostgreSQL.
 *
 * Mocked services allow us to simulate successful API responses,
 * failed requests, and operations that are still in progress.
 */
describe('RulesPage', () => {
  let component: RulesPage;
  let fixture: ComponentFixture<RulesPage>;
  let dialog: HTMLDialogElement;

  // Mock service methods are recreated before every test
  // so that tests remain independent of one another.
  let rulesService: {
    getRules: ReturnType<typeof vi.fn>;
    getRule: ReturnType<typeof vi.fn>;
    createRule: ReturnType<typeof vi.fn>;
    updateRule: ReturnType<typeof vi.fn>;
    deleteRule: ReturnType<typeof vi.fn>;
  };

  let plaidService: {
    getAccounts: ReturnType<typeof vi.fn>;
  };

  // Example active rule applying to one specific account.
  const mockRule: Rule = {
    id: 1,
    description: 'Avoid spending more than $100 on restaurants.',
    account_ids: ['account-123'],
    enabled: true,
    created_at: '2026-12-01T12:00:00Z',
  };

  // Example disabled rule applying to all accounts.
  const disabledRule: Rule = {
    id: 2,
    description: 'Avoid unnecessary purchases.',
    account_ids: [],
    enabled: false,
    created_at: '2026-12-01T12:00:00Z',
  };

  /**
   * Example Plaid accounts matching the application's
   * shared PlaidAccount interface.
   *
   * Different account types allow us to test account
   * labels, icons, and multiple-account selection.
   */
  const checkingAccount: PlaidAccount = {
    account_id: 'account-123',
    item_id: 'item-1',
    institution_name: 'Chase',
    name: 'Checking',
    official_name: 'Chase Checking',
    account_type: 'depository',
    account_subtype: 'checking',
    mask: '1234',
    current_balance: 2000,
    available_balance: 2000,
    currency_code: 'USD',
  };

  const savingsAccount: PlaidAccount = {
    ...checkingAccount,
    account_id: 'account-456',
    name: 'Savings',
    official_name: 'Chase Savings',
    account_subtype: 'savings',
    mask: '5678',
    current_balance: 5000,
    available_balance: 5000,
  };

  const creditAccount: PlaidAccount = {
    ...checkingAccount,
    account_id: 'account-789',
    name: 'Credit Card',
    official_name: 'Chase Credit Card',
    account_type: 'credit',
    account_subtype: 'credit card',
    mask: '9012',
  };

  const mockAccounts = [checkingAccount, savingsAccount, creditAccount];

  /**
   * Configure a fresh Angular component and mock services
   * before each test.
   */
  beforeEach(async () => {
    rulesService = {
      getRules: vi.fn().mockReturnValue(of({ rules: [mockRule] })),
      getRule: vi.fn().mockReturnValue(of(mockRule)),
      createRule: vi.fn().mockReturnValue(of(void 0)),
      updateRule: vi.fn().mockReturnValue(of(mockRule)),
      deleteRule: vi.fn().mockReturnValue(of(void 0)),
    };

    plaidService = {
      getAccounts: vi.fn().mockReturnValue(of({ accounts: mockAccounts })),
    };

    await TestBed.configureTestingModule({
      imports: [RulesPage],
      providers: [
        { provide: RulesService, useValue: rulesService },
        { provide: PlaidService, useValue: plaidService },
        provideRouter([]),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(RulesPage);
    component = fixture.componentInstance;

    // Triggers ngOnInit and retrieves the initial rules
    // and connected accounts from the mocked services.
    fixture.detectChanges();

    dialog = (fixture.nativeElement as HTMLElement).querySelector('dialog') as HTMLDialogElement;

    /**
     * Simulate native dialog operations explicitly.
     *
     * Browser dialog behavior is not consistently implemented
     * across DOM testing environments. These mocks allow us
     * to test opening and closing the modal reliably.
     */
    dialog.showModal = vi.fn(() => {
      dialog.setAttribute('open', '');
    });

    dialog.close = vi.fn(() => {
      dialog.removeAttribute('open');
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ==================================================
  // Component initialization and data retrieval
  // ==================================================

  /** Verify that Angular successfully creates the component. */
  it('should create the component', () => {
    expect(component).toBeTruthy();
  });

  /** Verify that rules are retrieved when the page opens. */
  it('should load rules on initialization', () => {
    expect(rulesService.getRules).toHaveBeenCalledTimes(1);
    expect(component.rules()).toEqual([mockRule]);
    expect(component.loading()).toBe(false);
  });

  /** Verify that all connected account types are retrieved. */
  it('should load connected accounts on initialization', () => {
    expect(plaidService.getAccounts).toHaveBeenCalledTimes(1);
    expect(component.accounts()).toEqual(mockAccounts);
    expect(component.accountsLoading()).toBe(false);
  });

  /**
   * Verify that loading remains active until the API
   * request finishes.
   */
  it('should track the rules loading state', () => {
    const response = new Subject<{ rules: Rule[] }>();

    rulesService.getRules.mockReturnValue(response);

    component.loadRules();

    expect(component.loading()).toBe(true);

    response.next({ rules: [mockRule] });
    response.complete();

    expect(component.loading()).toBe(false);
    expect(component.rules()).toEqual([mockRule]);
  });

  /** Verify that failed rule requests display an error. */
  it('should handle a failed rules request', () => {
    rulesService.getRules.mockReturnValue(throwError(() => new Error('Server unavailable')));

    component.loadRules();

    expect(component.errorMessage()).toContain('Unable to load rules');
    expect(component.loading()).toBe(false);
  });

  /** Verify that retrying clears a previous loading error. */
  it('should clear previous errors when reloading rules', () => {
    component.errorMessage.set('Previous error');

    component.loadRules();

    expect(component.errorMessage()).toBe('');
  });

  /** Verify loading behavior for connected accounts. */
  it('should track the account loading state', () => {
    const response = new Subject<{
      accounts: PlaidAccount[];
    }>();

    plaidService.getAccounts.mockReturnValue(response);

    component.loadAccounts();

    expect(component.accountsLoading()).toBe(true);

    response.next({ accounts: mockAccounts });
    response.complete();

    expect(component.accountsLoading()).toBe(false);
    expect(component.accounts()).toEqual(mockAccounts);
  });

  /** Verify that account failures are reported separately. */
  it('should handle a failed accounts request', () => {
    plaidService.getAccounts.mockReturnValue(throwError(() => new Error('Server unavailable')));

    component.loadAccounts();

    expect(component.accountError()).toContain('Unable to load');
    expect(component.accountsLoading()).toBe(false);
  });

  // ==================================================
  // Computed summary statistics
  // ==================================================

  /**
   * Verify that summary statistics distinguish between
   * active and disabled rules.
   */
  it('should calculate rule summary statistics', () => {
    component.rules.set([mockRule, disabledRule]);

    expect(component.rules()).toHaveLength(2);
    expect(component.activeCount()).toBe(1);
    expect(component.disabledCount()).toBe(1);
  });

  /** Verify that statistics update when the collection changes. */
  it('should recalculate statistics when rules change', () => {
    component.rules.set([mockRule, { ...disabledRule, enabled: true }]);

    expect(component.activeCount()).toBe(2);
    expect(component.disabledCount()).toBe(0);

    component.rules.set([]);

    expect(component.activeCount()).toBe(0);
    expect(component.disabledCount()).toBe(0);
  });

  // ==================================================
  // Modal management
  // ==================================================

  /**
   * Verify that creation opens a blank modal and defaults
   * to applying the new rule to all accounts.
   */
  it('should open a blank creation form', () => {
    component.description = 'Previous description';
    component.scope = 'specific';
    component.selectedAccountIds.set(['account-123']);

    component.startCreate();

    expect(dialog.showModal).toHaveBeenCalled();
    expect(dialog.open).toBe(true);
    expect(component.editingId()).toBeNull();
    expect(component.description).toBe('');
    expect(component.scope).toBe('all');
    expect(component.selectedAccountIds()).toEqual([]);
  });

  /**
   * Verify that editing populates the modal with the
   * selected rule's description and account scope.
   */
  it('should populate the edit form', () => {
    component.startEdit(mockRule);

    expect(dialog.open).toBe(true);
    expect(component.editingId()).toBe(mockRule.id);
    expect(component.description).toBe(mockRule.description);
    expect(component.scope).toBe('specific');

    expect(component.selectedAccountIds()).toEqual(['account-123']);
  });

  /** Verify that an empty account array selects all accounts. */
  it('should edit a rule applying to all accounts', () => {
    component.startEdit(disabledRule);

    expect(component.scope).toBe('all');
    expect(component.selectedAccountIds()).toEqual([]);
  });

  /**
   * Verify that editing account selections does not mutate
   * the original stored rule before the user saves.
   */
  it('should preserve the original rule during editing', () => {
    component.startEdit(mockRule);

    component.toggleAccount('account-456');

    expect(component.selectedAccountIds()).toEqual(['account-123', 'account-456']);

    expect(mockRule.account_ids).toEqual(['account-123']);
  });

  /** Verify that Cancel closes the modal without saving. */
  it('should discard unsaved changes when canceled', () => {
    component.startCreate();
    component.description = 'Unsaved rule';

    component.cancelForm();

    expect(dialog.close).toHaveBeenCalled();
    expect(dialog.open).toBe(false);
    expect(component.description).toBe('');
    expect(rulesService.createRule).not.toHaveBeenCalled();
  });

  /** Verify that cancellation is blocked during a save. */
  it('should prevent cancellation while saving', () => {
    component.startCreate();
    component.saving.set(true);

    component.cancelForm();

    expect(dialog.open).toBe(true);
    expect(dialog.close).not.toHaveBeenCalled();
  });

  /**
   * Verify that pressing Escape uses the same cancellation
   * logic as the Cancel and Close buttons.
   */
  it('should handle the dialog cancel event', () => {
    component.startCreate();

    const event = new Event('cancel', {
      cancelable: true,
    });

    component.onDialogCancel(event);

    expect(event.defaultPrevented).toBe(true);
    expect(dialog.open).toBe(false);
  });

  // ==================================================
  // Individual and bulk account selection
  // ==================================================

  /** Verify that an account can be selected. */
  it('should select an individual account', () => {
    component.toggleAccount('account-123');

    expect(component.isAccountSelected('account-123')).toBe(true);
    expect(component.selectedAccountIds()).toEqual(['account-123']);
  });

  /** Verify that selecting an existing selection removes it. */
  it('should deselect an individual account', () => {
    component.toggleAccount('account-123');
    component.toggleAccount('account-123');

    expect(component.isAccountSelected('account-123')).toBe(false);
    expect(component.selectedAccountIds()).toEqual([]);
  });

  /** Verify that multiple account IDs can be selected together. */
  it('should select multiple accounts', () => {
    component.toggleAccount('account-123');
    component.toggleAccount('account-456');

    expect(component.selectedAccountIds()).toEqual(['account-123', 'account-456']);
  });

  /** Verify that Select All selects every current account. */
  it('should select all connected accounts', () => {
    component.toggleAllAccounts();

    expect(component.selectedAccountIds()).toEqual(['account-123', 'account-456', 'account-789']);

    expect(component.allAccountsSelected()).toBe(true);
  });

  /** Verify that Deselect All clears existing selections. */
  it('should deselect all connected accounts', () => {
    component.toggleAllAccounts();
    component.toggleAllAccounts();

    expect(component.selectedAccountIds()).toEqual([]);
    expect(component.allAccountsSelected()).toBe(false);
  });

  /** An empty account collection should not count as selected. */
  it('should handle an empty connected accounts list', () => {
    component.accounts.set([]);

    expect(component.allAccountsSelected()).toBe(false);

    component.toggleAllAccounts();

    expect(component.selectedAccountIds()).toEqual([]);
  });

  /**
   * Verify that individual selection respects the backend's
   * maximum of 50 distinct account IDs.
   */
  it('should prevent selecting more than 50 accounts', () => {
    const selected = Array.from({ length: 50 }, (_, index) => `account-${index}`);

    component.selectedAccountIds.set(selected);

    component.toggleAccount('extra-account');

    expect(component.selectedAccountIds()).toHaveLength(50);
    expect(component.formError()).toContain('50');
  });

  /** Verify that bulk selection also respects the backend limit. */
  it('should reject selecting all when there are over 50 accounts', () => {
    component.accounts.set(
      Array.from({ length: 51 }, (_, index) => ({
        ...checkingAccount,
        account_id: `account-${index}`,
      })),
    );

    component.toggleAllAccounts();

    expect(component.selectedAccountIds()).toEqual([]);
    expect(component.formError()).toContain('50');
  });

  // ==================================================
  // Form validation
  // ==================================================

  /** Verify that empty or whitespace-only descriptions are rejected. */
  it('should reject empty descriptions', () => {
    component.description = '';

    expect(component.canSave()).toBe(false);

    component.description = '   ';

    expect(component.canSave()).toBe(false);
  });

  /** Verify that descriptions cannot exceed the backend limit. */
  it('should reject descriptions exceeding 500 characters', () => {
    component.description = 'a'.repeat(501);

    expect(component.canSave()).toBe(false);
  });

  /** Verify that the exact maximum length remains valid. */
  it('should accept a 500-character description', () => {
    component.description = 'a'.repeat(500);

    expect(component.canSave()).toBe(true);
  });

  /** All-account rules do not require individual selections. */
  it('should allow valid rules applying to all accounts', () => {
    component.description = 'Avoid unnecessary purchases.';
    component.scope = 'all';

    expect(component.canSave()).toBe(true);
  });

  /**
   * An empty specific-account selection must never be sent
   * because the backend would interpret it as all accounts.
   */
  it('should require at least one specific account', () => {
    component.description = 'Avoid unnecessary purchases.';
    component.scope = 'specific';

    expect(component.canSave()).toBe(false);

    component.saveRule();

    expect(rulesService.createRule).not.toHaveBeenCalled();
  });

  /** Verify that valid specific-account selections are accepted. */
  it('should accept valid specific account selections', () => {
    component.description = 'Avoid unnecessary purchases.';
    component.scope = 'specific';
    component.selectedAccountIds.set(['account-123']);

    expect(component.canSave()).toBe(true);
  });

  /** Reject account IDs that are not currently connected. */
  it('should reject unknown account IDs', () => {
    component.description = 'Avoid unnecessary purchases.';
    component.scope = 'specific';
    component.selectedAccountIds.set(['unknown-account']);

    expect(component.canSave()).toBe(false);
  });

  /** Reject account selections exceeding the maximum size. */
  it('should reject more than 50 selected accounts', () => {
    component.description = 'Avoid unnecessary purchases.';
    component.scope = 'specific';

    component.selectedAccountIds.set(Array.from({ length: 51 }, (_, index) => `account-${index}`));

    expect(component.canSave()).toBe(false);
  });

  /** Prevent submission before account loading completes. */
  it('should block specific-account saves while accounts load', () => {
    component.description = 'Avoid unnecessary purchases.';
    component.scope = 'specific';
    component.selectedAccountIds.set(['account-123']);
    component.accountsLoading.set(true);

    expect(component.canSave()).toBe(false);
  });

  /** Prevent submission when account ownership cannot be verified. */
  it('should block specific-account saves after an account error', () => {
    component.description = 'Avoid unnecessary purchases.';
    component.scope = 'specific';
    component.selectedAccountIds.set(['account-123']);
    component.accountError.set('Unable to load accounts');

    expect(component.canSave()).toBe(false);
  });

  /** Prevent duplicate submissions during an existing save. */
  it('should prevent duplicate saves', () => {
    component.description = 'Avoid unnecessary purchases.';
    component.saving.set(true);

    expect(component.canSave()).toBe(false);

    component.saveRule();

    expect(rulesService.createRule).not.toHaveBeenCalled();
  });

  // ==================================================
  // Rule creation
  // ==================================================

  /**
   * Verify that new rules are enabled automatically,
   * descriptions are trimmed, and the list is refreshed.
   */
  it('should create an active rule for all accounts', () => {
    component.startCreate();
    component.description = '  Avoid gambling expenses.  ';

    component.saveRule();

    expect(rulesService.createRule).toHaveBeenCalledWith({
      description: 'Avoid gambling expenses.',
      account_ids: [],
      enabled: true,
    });

    expect(component.successMessage()).toBe('Rule created successfully!');

    expect(rulesService.getRules).toHaveBeenCalledTimes(2);
    expect(dialog.open).toBe(false);
    expect(component.saving()).toBe(false);
  });

  /** Verify that every selected account is included in creation. */
  it('should create a rule for multiple specific accounts', () => {
    component.startCreate();
    component.description = 'Avoid unnecessary purchases.';
    component.scope = 'specific';

    component.selectedAccountIds.set(['account-123', 'account-456']);

    component.saveRule();

    expect(rulesService.createRule).toHaveBeenCalledWith({
      description: 'Avoid unnecessary purchases.',
      account_ids: ['account-123', 'account-456'],
      enabled: true,
    });
  });

  /**
   * Verify that choosing all accounts ignores any previous
   * temporary specific-account selections.
   */
  it('should use an empty account array for all-account rules', () => {
    component.startCreate();
    component.description = 'Avoid unnecessary purchases.';

    component.selectedAccountIds.set(['account-123']);
    component.scope = 'all';

    component.saveRule();

    expect(rulesService.createRule).toHaveBeenCalledWith({
      description: 'Avoid unnecessary purchases.',
      account_ids: [],
      enabled: true,
    });
  });

  /**
   * Verify that failed saves preserve the user's input
   * and leave the modal open for another attempt.
   */
  it('should handle a failed rule creation', () => {
    rulesService.createRule.mockReturnValue(throwError(() => new Error('Server unavailable')));

    component.startCreate();
    component.description = 'Avoid gambling expenses.';

    component.saveRule();

    expect(component.formError()).toContain('Unable to save');
    expect(component.description).toBe('Avoid gambling expenses.');

    expect(dialog.open).toBe(true);
    expect(component.saving()).toBe(false);
  });

  /** Verify that saving remains active until the request finishes. */
  it('should track the saving state', () => {
    const response = new Subject<void>();

    rulesService.createRule.mockReturnValue(response);

    component.startCreate();
    component.description = 'Avoid gambling expenses.';

    component.saveRule();

    expect(component.saving()).toBe(true);

    response.next();
    response.complete();

    expect(component.saving()).toBe(false);
    expect(dialog.open).toBe(false);
  });

  // ==================================================
  // Rule editing
  // ==================================================

  /** Verify that editing uses PUT rather than creating a new rule. */
  it('should update an existing rule', () => {
    component.startEdit(mockRule);
    component.description = 'Updated spending rule.';

    component.saveRule();

    expect(rulesService.updateRule).toHaveBeenCalledWith(1, {
      description: 'Updated spending rule.',
      account_ids: ['account-123'],
      enabled: true,
    });

    expect(rulesService.createRule).not.toHaveBeenCalled();

    expect(component.successMessage()).toBe('Rule updated successfully!');

    expect(dialog.open).toBe(false);
  });

  /**
   * Editing a disabled rule must not accidentally activate it.
   */
  it('should preserve disabled status when editing', () => {
    component.startEdit(disabledRule);
    component.description = 'Updated disabled rule.';

    component.saveRule();

    expect(rulesService.updateRule).toHaveBeenCalledWith(2, {
      description: 'Updated disabled rule.',
      account_ids: [],
      enabled: false,
    });
  });

  /** Verify that editing can change a rule to all accounts. */
  it('should update an existing rule to apply to all accounts', () => {
    component.startEdit(mockRule);
    component.scope = 'all';

    component.saveRule();

    expect(rulesService.updateRule).toHaveBeenCalledWith(1, {
      description: mockRule.description,
      account_ids: [],
      enabled: true,
    });
  });

  // ==================================================
  // Enabling and disabling rules
  // ==================================================

  /**
   * Verify that disabling preserves the complete rule
   * description and account scope.
   */
  it('should disable an active rule', () => {
    rulesService.updateRule.mockReturnValue(of({ ...mockRule, enabled: false }));

    component.toggleEnabled(mockRule);

    expect(rulesService.updateRule).toHaveBeenCalledWith(1, {
      description: mockRule.description,
      account_ids: mockRule.account_ids,
      enabled: false,
    });

    expect(component.rules()[0].enabled).toBe(false);
    expect(component.activeCount()).toBe(0);
    expect(component.disabledCount()).toBe(1);
    expect(component.successMessage()).toBe('Rule disabled.');
    expect(component.workingId()).toBeNull();
  });

  /** Verify that a disabled rule can be re-enabled. */
  it('should enable a disabled rule', () => {
    component.rules.set([mockRule, disabledRule]);

    rulesService.updateRule.mockReturnValue(of({ ...disabledRule, enabled: true }));

    component.toggleEnabled(disabledRule);

    expect(rulesService.updateRule).toHaveBeenCalledWith(2, {
      description: disabledRule.description,
      account_ids: [],
      enabled: true,
    });

    expect(component.activeCount()).toBe(2);
    expect(component.disabledCount()).toBe(0);
    expect(component.successMessage()).toBe('Rule enabled.');
  });

  /** Verify that failed updates preserve the current rule state. */
  it('should handle a failed activation update', () => {
    rulesService.updateRule.mockReturnValue(throwError(() => new Error('Server unavailable')));

    component.toggleEnabled(mockRule);

    expect(component.errorMessage()).toContain('Unable to update rule status');

    expect(component.rules()[0].enabled).toBe(true);
    expect(component.workingId()).toBeNull();
  });

  /** Prevent simultaneous rule mutations. */
  it('should block activation updates during another operation', () => {
    component.workingId.set(2);

    component.toggleEnabled(mockRule);

    expect(rulesService.updateRule).not.toHaveBeenCalled();
  });

  /** Prevent activation updates while a rule is being saved. */
  it('should block activation updates while saving', () => {
    component.saving.set(true);

    component.toggleEnabled(mockRule);

    expect(rulesService.updateRule).not.toHaveBeenCalled();
  });

  // ==================================================
  // Rule deletion
  // ==================================================

  /** Verify that canceling confirmation preserves the rule. */
  it('should preserve a rule when deletion is canceled', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);

    component.deleteRule(mockRule);

    expect(rulesService.deleteRule).not.toHaveBeenCalled();
    expect(component.rules()).toEqual([mockRule]);
  });

  /** Verify that confirmed deletion removes only the selected rule. */
  it('should delete a rule after confirmation', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    component.rules.set([mockRule, disabledRule]);

    component.deleteRule(mockRule);

    expect(rulesService.deleteRule).toHaveBeenCalledWith(1);
    expect(component.rules()).toEqual([disabledRule]);
    expect(component.successMessage()).toBe('Rule deleted.');
    expect(component.workingId()).toBeNull();
  });

  /** Verify that a failed deletion does not remove the rule. */
  it('should preserve a rule when deletion fails', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    rulesService.deleteRule.mockReturnValue(throwError(() => new Error('Server unavailable')));

    component.deleteRule(mockRule);

    expect(component.rules()).toEqual([mockRule]);

    expect(component.errorMessage()).toContain('Unable to delete rule');

    expect(component.workingId()).toBeNull();
  });

  /** Prevent deletion during another rule mutation. */
  it('should block deletion during another operation', () => {
    component.workingId.set(2);

    component.deleteRule(mockRule);

    expect(rulesService.deleteRule).not.toHaveBeenCalled();
  });

  /** Prevent deletion while a rule is being saved. */
  it('should block deletion while saving', () => {
    component.saving.set(true);

    component.deleteRule(mockRule);

    expect(rulesService.deleteRule).not.toHaveBeenCalled();
  });

  // ==================================================
  // Account display helpers
  // ==================================================

  /** Verify that account labels include masked account numbers. */
  it('should format account names with masked numbers', () => {
    expect(component.accountLabel('account-123')).toBe('Checking •••• 1234');
  });

  /** Verify that accounts without a mask still display correctly. */
  it('should format account names without masked numbers', () => {
    component.accounts.set([{ ...checkingAccount, mask: null }]);

    expect(component.accountLabel('account-123')).toBe('Checking');
  });

  /** Unknown accounts should not expose raw Plaid IDs. */
  it('should provide a fallback for unknown accounts', () => {
    expect(component.accountLabel('unknown')).toBe('Connected account');
  });

  /** Verify that empty account scopes display All accounts. */
  it('should display the all-account scope', () => {
    expect(component.accountScope(disabledRule)).toBe('All accounts');
  });

  /** Verify that multiple account names appear in the rule scope. */
  it('should display multiple account names', () => {
    const rule: Rule = {
      ...mockRule,
      account_ids: ['account-123', 'account-456'],
    };

    expect(component.accountScope(rule)).toBe('Checking •••• 1234, Savings •••• 5678');
  });

  /** Verify recognizable icons for different account types. */
  it('should return appropriate account icons', () => {
    expect(component.accountIcon(checkingAccount)).toBe('account_balance');

    expect(component.accountIcon(savingsAccount)).toBe('savings');

    expect(component.accountIcon(creditAccount)).toBe('credit_card');
  });

  /** Verify that account subtype labels are capitalized. */
  it('should format account subtype labels', () => {
    expect(component.accountTypeLabel(checkingAccount)).toBe('Checking');
  });

  /** Verify that account type is used when no subtype exists. */
  it('should fall back to the account type', () => {
    expect(
      component.accountTypeLabel({
        ...checkingAccount,
        account_subtype: null,
      }),
    ).toBe('Depository');
  });

  // ==================================================
  // Navigation
  // ==================================================

  /** Verify that the dashboard button uses Angular routing. */
  it('should navigate back to the dashboard', () => {
    const router = TestBed.inject(Router);

    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    component.backToDashboard();

    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  // ==================================================
  // Rendered template and HTML event bindings
  // ==================================================

  /**
   * Verify that clicking the actual Create Rule button
   * opens the modal through its Angular event binding.
   */
  it('should open the modal when Create Rule is clicked', () => {
    const page = fixture.nativeElement as HTMLElement;

    const button = page.querySelector('.create-button') as HTMLButtonElement;

    button.click();
    fixture.detectChanges();

    expect(dialog.open).toBe(true);
    expect(component.editingId()).toBeNull();
  });

  /** Verify the empty state appears when no rules exist. */
  it('should render the empty rules state', () => {
    component.rules.set([]);

    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;

    expect(page.querySelector('.empty-state')?.textContent).toContain('No rules yet');
  });

  /** Verify that stored rule descriptions appear in the template. */
  it('should render existing spending rules', () => {
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;

    expect(page.querySelectorAll('.rule-card')).toHaveLength(1);

    expect(page.querySelector('.rule-description')?.textContent).toContain(mockRule.description);
  });

  /**
   * Verify that typing into the description textarea updates
   * the component through Angular's ngModel binding.
   */
  it('should update the description when the user types', async () => {
    component.startCreate();

    fixture.detectChanges();
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;

    const textarea = page.querySelector('#ruleDescription') as HTMLTextAreaElement;

    textarea.value = 'Avoid gambling expenses.';

    textarea.dispatchEvent(new Event('input', { bubbles: true }));

    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.description).toBe('Avoid gambling expenses.');

    expect(page.querySelector('.character-counter')?.textContent).toContain('24/500');
  });

  /** Verify that selecting an actual checkbox updates form state. */
  it('should update selection when an account checkbox is clicked', async () => {
    component.startCreate();
    component.scope = 'specific';

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;

    const checkbox = page.querySelector(
      '.account-option input[type="checkbox"]',
    ) as HTMLInputElement;

    expect(checkbox).not.toBeNull();

    checkbox.click();

    fixture.detectChanges();

    expect(component.selectedAccountIds()).toEqual(['account-123']);
  });

  /** Verify that the actual Edit button opens the populated form. */
  it('should open an existing rule when Edit is clicked', () => {
    const page = fixture.nativeElement as HTMLElement;

    const editButton = page.querySelector('.card-actions .secondary-button') as HTMLButtonElement;

    editButton.click();
    fixture.detectChanges();

    expect(dialog.open).toBe(true);
    expect(component.editingId()).toBe(mockRule.id);
    expect(component.description).toBe(mockRule.description);
  });

  /** Verify that the rendered activation switch invokes the API. */
  it('should update activation when the switch is clicked', () => {
    rulesService.updateRule.mockReturnValue(of({ ...mockRule, enabled: false }));

    const page = fixture.nativeElement as HTMLElement;

    const toggle = page.querySelector('.toggle-switch') as HTMLButtonElement;

    toggle.click();
    fixture.detectChanges();

    expect(component.rules()[0].enabled).toBe(false);
    expect(toggle.getAttribute('aria-checked')).toBe('false');
  });

  /** Verify that the rendered Delete button invokes deletion. */
  it('should delete a rule when the Delete button is clicked', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    const page = fixture.nativeElement as HTMLElement;

    const deleteButton = page.querySelector('.card-actions .danger-button') as HTMLButtonElement;

    deleteButton.click();
    fixture.detectChanges();

    expect(rulesService.deleteRule).toHaveBeenCalledWith(1);
    expect(page.querySelectorAll('.rule-card')).toHaveLength(0);
  });

  /** Verify that the rendered summary cards display current counts. */
  it('should render updated summary statistics', () => {
    component.rules.set([mockRule, disabledRule]);

    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;

    const values = Array.from(page.querySelectorAll('.summary-card strong')).map((element) =>
      element.textContent?.trim(),
    );

    expect(values).toEqual(['2', '1', '1']);
  });
});
