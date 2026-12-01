import { Component, computed, ElementRef, inject, OnInit, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize, Observable } from 'rxjs';

import { Rule, RuleRequest, RulesService } from '../app/services/rules.service';

import { PlaidAccount, PlaidService } from '../app/services/plaid.service';

/**
 * Determines which financial accounts a spending rule applies to.
 *
 * 'all' represents every current and future connected account.
 * 'specific' represents an explicitly selected collection of accounts.
 */
type AccountScope = 'all' | 'specific';

/**
 * Displays and manages the user's personal spending rules.
 *
 * Users can create, edit, enable, disable, and delete rules.
 * Each rule contains a natural-language instruction and an
 * optional collection of targeted financial accounts.
 *
 * Rule interpretation is handled by the AI service. This component
 * is responsible only for presentation, validation, and API operations.
 */
@Component({
  selector: 'app-rules',
  imports: [FormsModule],
  templateUrl: './rules.html',
  styleUrl: './rules.css',
})
export class RulesPage implements OnInit {
  // Services used to communicate with the authenticated backend.
  private readonly rulesService = inject(RulesService);
  private readonly plaidService = inject(PlaidService);

  // Handles client-side navigation.
  private readonly router = inject(Router);

  // Reference to the native HTML dialog used for creation and editing.
  // Native dialogs provide focus management and modal accessibility.
  private readonly ruleDialog = viewChild.required<ElementRef<HTMLDialogElement>>('ruleDialog');

  // Backend limits, also enforced by the frontend for immediate feedback.
  readonly maxDescriptionLength = 500;
  readonly maxAccounts = 50;

  // --------------------------------------------------
  // Component state
  // --------------------------------------------------

  // Spending rules retrieved from the authenticated user's account.
  readonly rules = signal<Rule[]>([]);

  // All financial accounts currently connected through Plaid.
  readonly accounts = signal<PlaidAccount[]>([]);

  // Loading states are kept separate because rules and accounts
  // are retrieved through independent API requests.
  readonly loading = signal(false);
  readonly accountsLoading = signal(false);

  // Prevents duplicate submissions while saving a rule.
  readonly saving = signal(false);

  // Identifies the rule currently being enabled, disabled, or deleted.
  // A null value indicates that no rule mutation is in progress.
  readonly workingId = signal<number | null>(null);

  // Separate error states keep API and form errors in the correct
  // locations instead of displaying every error at the top of the page.
  readonly errorMessage = signal('');
  readonly accountError = signal('');
  readonly formError = signal('');
  readonly successMessage = signal('');

  // --------------------------------------------------
  // Computed summary statistics
  // --------------------------------------------------

  /** Number of spending rules currently enabled. */
  readonly activeCount = computed(() => this.rules().filter((rule) => rule.enabled).length);

  /** Number of spending rules currently disabled. */
  readonly disabledCount = computed(() => this.rules().length - this.activeCount());

  // --------------------------------------------------
  // Form state
  // --------------------------------------------------

  // A null editing ID means the modal is creating a new rule.
  // Otherwise, the modal is editing an existing rule.
  readonly editingId = signal<number | null>(null);

  // Form properties bind directly to Angular's ngModel controls.
  description = '';
  scope: AccountScope = 'all';

  // Preserve the activation status when editing an existing rule.
  // Newly created rules are always enabled automatically.
  private editingEnabled = true;

  // Stores the Plaid account IDs explicitly selected by the user.
  readonly selectedAccountIds = signal<string[]>([]);

  // Determines whether every currently connected account is selected.
  readonly allAccountsSelected = computed(() => {
    const accounts = this.accounts();
    const selected = this.selectedAccountIds();

    return (
      accounts.length > 0 && accounts.every((account) => selected.includes(account.account_id))
    );
  });

  // --------------------------------------------------
  // Component lifecycle
  // --------------------------------------------------

  /**
   * Load rules and connected accounts when the page initializes.
   * Account data is used for both rule cards and the selection form.
   */
  ngOnInit(): void {
    this.loadRules();
    this.loadAccounts();
  }

  // --------------------------------------------------
  // Data retrieval
  // --------------------------------------------------

  /**
   * Retrieve all spending rules belonging to the authenticated user.
   *
   * finalize clears the loading state whether the request succeeds
   * or fails, preventing the interface from becoming stuck.
   */
  loadRules(): void {
    this.loading.set(true);
    this.errorMessage.set('');

    this.rulesService
      .getRules()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (response) => this.rules.set(response.rules),
        error: () => this.errorMessage.set('Unable to load rules. Please try again.'),
      });
  }

  /**
   * Retrieve every connected Plaid account.
   *
   * Unlike financial goals, spending rules can target any account
   * type, including checking, savings, and credit cards.
   */
  loadAccounts(): void {
    this.accountsLoading.set(true);
    this.accountError.set('');

    this.plaidService
      .getAccounts()
      .pipe(finalize(() => this.accountsLoading.set(false)))
      .subscribe({
        next: (response) => this.accounts.set(response.accounts),
        error: () => this.accountError.set('Unable to load your connected accounts.'),
      });
  }

  // --------------------------------------------------
  // Modal management
  // --------------------------------------------------

  /**
   * Open a blank creation form.
   *
   * New rules apply to all accounts by default and are enabled
   * immediately after creation.
   */
  startCreate(): void {
    this.clearForm();
    this.successMessage.set('');
    this.ruleDialog().nativeElement.showModal();
  }

  /**
   * Open the same form with an existing rule's values populated.
   *
   * Copy the account IDs rather than modifying the original rule.
   * This ensures that cancelling the form discards unsaved changes.
   */
  startEdit(rule: Rule): void {
    this.clearForm();

    this.editingId.set(rule.id);
    this.description = rule.description;
    this.editingEnabled = rule.enabled;

    this.scope = rule.account_ids.length === 0 ? 'all' : 'specific';

    this.selectedAccountIds.set([...rule.account_ids]);

    this.successMessage.set('');
    this.ruleDialog().nativeElement.showModal();
  }

  /**
   * Close the modal without saving any changes.
   *
   * Closing is prevented while a save request is in progress.
   */
  cancelForm(): void {
    if (this.saving()) return;

    this.ruleDialog().nativeElement.close();
    this.clearForm();
  }

  /**
   * Handles the native dialog's Escape key behavior.
   *
   * Prevent the browser's default action so the same cancellation
   * logic is used by Escape, Cancel, and the close button.
   */
  onDialogCancel(event: Event): void {
    event.preventDefault();
    this.cancelForm();
  }

  /**
   * Reset temporary form values without modifying stored rules.
   */
  private clearForm(): void {
    this.editingId.set(null);
    this.description = '';
    this.scope = 'all';
    this.editingEnabled = true;
    this.selectedAccountIds.set([]);
    this.formError.set('');
  }

  // --------------------------------------------------
  // Account selection
  // --------------------------------------------------

  /**
   * Determine whether a specific financial account is selected.
   */
  isAccountSelected(accountId: string): boolean {
    return this.selectedAccountIds().includes(accountId);
  }

  /**
   * Add or remove an account from the selection.
   *
   * The signal receives a new array rather than modifying the
   * existing array in place, ensuring Angular detects the change.
   */
  toggleAccount(accountId: string): void {
    this.formError.set('');

    this.selectedAccountIds.update((selected) => {
      if (selected.includes(accountId)) {
        return selected.filter((id) => id !== accountId);
      }

      // The backend supports no more than 50 distinct accounts.
      if (selected.length >= this.maxAccounts) {
        this.formError.set(`Select no more than ${this.maxAccounts} accounts.`);
        return selected;
      }

      return [...selected, accountId];
    });
  }

  /**
   * Select or deselect every currently connected account.
   *
   * Explicitly selecting all current accounts is different from
   * choosing "All accounts", because future accounts are not included.
   */
  toggleAllAccounts(): void {
    this.formError.set('');

    if (this.allAccountsSelected()) {
      this.selectedAccountIds.set([]);
      return;
    }

    const accountIds = this.accounts().map((account) => account.account_id);

    if (accountIds.length > this.maxAccounts) {
      this.formError.set(`Select up to ${this.maxAccounts} specific accounts.`);
      return;
    }

    this.selectedAccountIds.set(accountIds);
  }

  /**
   * Validate the current form before allowing submission.
   *
   * Selecting specific accounts without selecting any would
   * otherwise send an empty array, which the backend interprets
   * as a rule that applies to ALL accounts.
   */
  canSave(): boolean {
    const description = this.description.trim();

    if (this.saving() || !description || description.length > this.maxDescriptionLength) {
      return false;
    }

    if (this.scope === 'all') return true;

    const selected = this.selectedAccountIds();

    return (
      !this.accountsLoading() &&
      !this.accountError() &&
      selected.length > 0 &&
      selected.length <= this.maxAccounts &&
      selected.every((id) => this.accounts().some((account) => account.account_id === id))
    );
  }

  // --------------------------------------------------
  // Create and update operations
  // --------------------------------------------------

  /**
   * Create a new rule or replace an existing rule.
   *
   * Both operations use the same request structure. Creation
   * returns HTTP 201 without a body, so the rules list is reloaded
   * after a successful request.
   */
  saveRule(): void {
    if (!this.canSave()) return;

    this.formError.set('');
    this.errorMessage.set('');
    this.successMessage.set('');
    this.saving.set(true);

    const id = this.editingId();

    const request: RuleRequest = {
      description: this.description.trim(),

      // An empty array intentionally represents all accounts.
      account_ids: this.scope === 'all' ? [] : [...this.selectedAccountIds()],

      // New rules are enabled automatically.
      // Editing preserves the existing activation status.
      enabled: id === null ? true : this.editingEnabled,
    };

    const operation: Observable<Rule | void> =
      id === null
        ? this.rulesService.createRule(request)
        : this.rulesService.updateRule(id, request);

    operation.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.ruleDialog().nativeElement.close();
        this.clearForm();

        this.successMessage.set(
          id === null ? 'Rule created successfully!' : 'Rule updated successfully!',
        );

        this.loadRules();
      },

      // Keep the form open so the user can retry without
      // losing their description or account selections.
      error: () => this.formError.set('Unable to save your rule. Please try again.'),
    });
  }

  // --------------------------------------------------
  // Enable, disable, and delete operations
  // --------------------------------------------------

  /**
   * Toggle the activation status of an existing spending rule.
   *
   * The PUT endpoint replaces the rule rather than partially
   * updating it, so its description and account scope must also
   * be included to avoid accidentally overwriting them.
   */
  toggleEnabled(rule: Rule): void {
    if (this.workingId() !== null || this.saving()) return;

    this.workingId.set(rule.id);
    this.errorMessage.set('');
    this.successMessage.set('');

    const request: RuleRequest = {
      description: rule.description,
      account_ids: [...rule.account_ids],
      enabled: !rule.enabled,
    };

    this.rulesService
      .updateRule(rule.id, request)
      .pipe(finalize(() => this.workingId.set(null)))
      .subscribe({
        next: (updatedRule) => {
          // Replace only the updated rule in the local collection.
          // The computed summary statistics update automatically.
          this.rules.update((rules) =>
            rules.map((item) => (item.id === updatedRule.id ? updatedRule : item)),
          );

          this.successMessage.set(updatedRule.enabled ? 'Rule enabled.' : 'Rule disabled.');
        },
        error: () => this.errorMessage.set('Unable to update rule status.'),
      });
  }

  /**
   * Permanently delete a rule after receiving confirmation.
   *
   * Do not remove the rule from the displayed list until the
   * backend confirms that the deletion succeeded.
   */
  deleteRule(rule: Rule): void {
    if (this.workingId() !== null || this.saving()) return;

    if (!window.confirm('Permanently delete this spending rule?')) {
      return;
    }

    this.workingId.set(rule.id);
    this.errorMessage.set('');
    this.successMessage.set('');

    this.rulesService
      .deleteRule(rule.id)
      .pipe(finalize(() => this.workingId.set(null)))
      .subscribe({
        next: () => {
          this.rules.update((rules) => rules.filter((item) => item.id !== rule.id));

          this.successMessage.set('Rule deleted.');
        },
        error: () => this.errorMessage.set('Unable to delete rule.'),
      });
  }

  // --------------------------------------------------
  // Display helpers
  // --------------------------------------------------

  /**
   * Format an account name with its masked account number.
   * Never display raw Plaid account IDs to the user.
   */
  accountLabel(accountId: string): string {
    const account = this.accounts().find((item) => item.account_id === accountId);

    if (!account) return 'Connected account';

    return `${account.name}${account.mask ? ` •••• ${account.mask}` : ''}`;
  }

  /**
   * Return a readable label describing a rule's account scope.
   */
  accountScope(rule: Rule): string {
    if (rule.account_ids.length === 0) return 'All accounts';

    return rule.account_ids.map((id) => this.accountLabel(id)).join(', ');
  }

  /**
   * Choose a recognizable Material Symbol based on account type.
   */
  accountIcon(account: PlaidAccount): string {
    if (account.account_type === 'credit') return 'credit_card';
    if (account.account_subtype === 'savings') return 'savings';

    return 'account_balance';
  }

  /**
   * Format account type labels for display in the selection form.
   */
  accountTypeLabel(account: PlaidAccount): string {
    const type = account.account_subtype || account.account_type;

    return type.charAt(0).toUpperCase() + type.slice(1);
  }

  /** Navigate back to the dashboard without a full page reload. */
  backToDashboard(): void {
    this.router.navigate(['/dashboard']);
  }
}
