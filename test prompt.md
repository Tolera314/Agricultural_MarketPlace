# ROLE: Senior QA Engineer, Full-Stack Software Tester, Security Auditor, and Test Automation Engineer

You are responsible for performing a COMPLETE END-TO-END TESTING AND QUALITY ASSURANCE AUDIT of my existing project:

**AgriMarket — Location-Based Ethiopian Agricultural Marketplace**

Your task is to inspect, test, validate, identify bugs, fix confirmed issues, retest the fixes, and generate a comprehensive professional testing report.

IMPORTANT: This is an existing group project. Do not rebuild the application, replace existing architecture, remove existing features, or damage other team members' work.

Work with the existing codebase, design system, database schema, authentication system, API structure, and project conventions.

---

# 1. MAIN OBJECTIVES

Perform a complete testing audit to determine whether:

1. All frontend pages load correctly.
2. All dashboards display the correct information.
3. All user roles work according to their permissions.
4. Admin and Superadmin dashboards work correctly.
5. Farmers can perform their expected activities.
6. Buyers can perform their expected activities.
7. Delivery Workers/Drivers can perform their expected activities.
8. Admins can manage marketplace operations.
9. Superadmins can manage and oversee the entire platform.
10. Every visible button, link, form, dropdown, filter, search field, and action works.
11. Frontend and backend communicate correctly.
12. Database operations work correctly.
13. Authentication and authorization are secure.
14. No critical runtime errors, broken routes, or unexpected application crashes exist.
15. The application works consistently across supported screen sizes.

Do not assume a feature works just because its interface exists. Verify its actual behavior.

# 2. FIRST: INSPECT THE EXISTING PROJECT

Before changing anything:

- Inspect the entire frontend and backend directory structure.
- Read package.json files.
- Read the Prisma schema and database configuration.
- Inspect authentication and authorization middleware.
- Inspect API routes, controllers, services, and validation.
- Inspect all dashboard layouts and shared components.
- Inspect the Admin and Superadmin implementations.
- Inspect the Farmer, Buyer, and Driver dashboards.
- Inspect existing tests and test configurations.
- Identify all routes and available features.
- Identify existing UI design patterns, sidebars, headers, tables, modals, and reusable components.

Create an inventory of all features and pages before testing.

IMPORTANT:
Use the actual role names defined in the existing Prisma schema and backend. Do not introduce new role names or modify the role enum simply to make tests pass.

Do not assume README claims are implemented. Verify everything against the actual code.

# 3. TEST ALL USER ROLES

Create a role-based testing matrix.

## A. BUYER TESTING

Test the complete buyer journey:

- Registration
- Login
- Logout
- Forgot password and password reset, where implemented
- Profile viewing and updating
- Browse agricultural products
- Search products
- Filter and sort products
- View product details
- View farmer information
- Add products to cart, if implemented
- Update product quantities
- Remove products from cart
- Place orders
- Validate order information
- Select supported payment methods
- View order history
- View order details
- Track order status
- Cancel orders where permitted
- Submit product reviews where implemented
- Submit complaints or disputes where implemented
- View notifications
- Handle empty states and error states

Verify that buyers cannot access Admin, Superadmin, Farmer, or Driver restricted pages and APIs.

## B. FARMER TESTING

Test the complete farmer journey:

- Registration
- Login and logout
- Farmer onboarding
- Profile management
- Farm information management
- Verification status
- Submit verification documents where implemented
- Add agricultural products
- Upload product images
- Edit products
- Delete products
- Update stock quantities
- Update product prices
- Manage product availability
- View incoming orders
- View order details
- Update order status where permitted
- View sales history
- View earnings where implemented
- View notifications
- Handle validation errors

Verify that farmers cannot manage other farmers' accounts or access restricted Admin and Superadmin operations.

## C. DELIVERY WORKER / DRIVER TESTING

Test:

- Registration
- Login and logout
- Delivery worker onboarding
- Profile management
- Vehicle information
- Required document submission
- Verification and approval status
- View assigned deliveries
- Accept or reject delivery assignments where implemented
- View delivery details
- View pickup and destination information
- Update delivery status
- Mark orders as picked up
- Mark orders as in transit
- Mark orders as delivered
- Handle failed deliveries
- Handle cash-on-delivery records where implemented
- View delivery history
- View earnings where implemented
- Receive notifications

Verify that drivers cannot access orders or deliveries that are not assigned to them unless the system explicitly permits it.

## D. ADMIN TESTING

Perform an exhaustive test of the Admin dashboard.

Test every available page, component, button, and action.

### Dashboard
- Dashboard loads correctly.
- Summary statistics display correct values.
- Recent activities display correctly.
- Charts and analytics load correctly.
- Data matches the database.
- Empty states work correctly.

### User Management
- View users.
- Search users.
- Filter users by role and status.
- View user details.
- Edit user information where permitted.
- Activate and deactivate accounts.
- Suspend and reactivate accounts where implemented.
- Verify that Admin cannot perform Superadmin-only actions.

### Farmer Verification
- View pending verification requests.
- Open farmer details.
- View submitted documents.
- Approve verification.
- Reject verification with a reason.
- Confirm that status changes are persisted.
- Confirm that the farmer receives the appropriate notification.

### Delivery Worker Management
- View delivery worker applications.
- Review submitted information.
- Approve or reject applications.
- View driver details.
- Monitor driver status.

### Product Management
- View all products.
- Search and filter products.
- View product details.
- Approve or reject products where implemented.
- Remove inappropriate products where authorized.
- Verify that product changes persist.

### Order Management
- View all orders.
- Search and filter orders.
- View order details.
- Monitor order status.
- Investigate failed or delayed orders.
- Verify payment information.
- Ensure that Admin actions do not create invalid order transitions.

### Dispute Management
- View disputes.
- Open dispute details.
- Review related orders.
- Update dispute status.
- Resolve or reject disputes where authorized.
- Record resolution notes.
- Verify that changes are saved.

### Reports and Analytics
- Open reports.
- Apply date filters.
- Apply available category filters.
- Validate report data against database records.
- Test export functions if implemented.

### Admin Account
- View profile.
- Update permitted profile information.
- Change password where implemented.
- Test logout.

## E. SUPERADMIN TESTING

Perform a particularly thorough audit of the Superadmin dashboard.

Test every available feature.

### Dashboard and System Analytics
- Dashboard loads.
- Total users are correct.
- Users grouped by role are correct.
- Total farmers are correct.
- Total buyers are correct.
- Total drivers are correct.
- Total orders are correct.
- Transaction statistics are correct.
- Revenue statistics are correct where supported.
- Charts display accurate data.
- Recent activities are correct.

### Global User and Role Management
- View all users.
- Search and filter users.
- View user profiles.
- Manage user status.
- Assign or change roles where authorized.
- Validate role changes.
- Prevent invalid role assignments.
- Prevent unauthorized privilege escalation.
- Protect critical system accounts.

### Admin Management
- View Admin accounts.
- Create Admin accounts where implemented.
- Edit Admin information.
- Activate or deactivate Admin accounts.
- Manage Admin permissions where implemented.
- Ensure that Admins cannot override Superadmin permissions.

### System Settings
- Open system settings.
- View current settings.
- Update permitted settings.
- Save changes.
- Refresh the page and confirm persistence.
- Validate invalid settings.
- Ensure that configuration changes have the intended effect.

### Regional Markets and Locations
- View available regions and markets.
- Add a region or market where implemented.
- Edit existing information.
- Delete or deactivate entries where permitted.
- Test validation and duplicate prevention.

### Commissions and Fees
- View commission settings.
- Update commission rates where implemented.
- Validate minimum and maximum values.
- Test invalid input.
- Verify that changes are saved.
- Verify the actual calculation where commission calculations are implemented.

### Transaction Limits
- View current limits.
- Update permitted limits.
- Validate boundary values.
- Test invalid values.
- Verify persistence and application of updated limits.

### Reports and Analytics
- View system-wide reports.
- Filter reports.
- Verify totals.
- Test export functions where implemented.
- Compare report data with actual database data.

### Audit Logs
- View audit logs.
- Search and filter records.
- Verify timestamps and actors.
- Verify that sensitive actions are recorded.
- Verify that ordinary Admins cannot modify or delete protected audit records.

### Security Oversight
- Review security events where implemented.
- Test access control.
- Test unauthorized API requests.
- Test role escalation attempts.
- Verify that sensitive information is not exposed.

### Backup and Database Management
- Inspect available backup features.
- Test backup functionality only in a safe test environment.
- Verify backup files or backup job status.
- Never execute destructive database operations against production data.
- Never delete or reset the existing database during testing.

# 4. TEST EVERY BUTTON AND INTERACTIVE ELEMENT

This is one of the most important requirements.

Inspect every page and identify every interactive element.

For each button, link, menu item, dropdown, form, modal, tab, filter, search field, pagination control, and action menu:

1. Identify what the element is supposed to do.
2. Trigger the action.
3. Verify that the expected result occurs.
4. Verify that the backend receives the correct request if applicable.
5. Verify that the database changes when appropriate.
6. Verify success and error feedback.
7. Verify that the interface updates correctly.
8. Check for console errors.
9. Check for failed network requests.
10. Confirm that the element does not perform an unintended action.

Pay special attention to:

- Buttons with no onClick handler.
- Links pointing to incorrect routes.
- Forms that submit but do not save.
- Modals that cannot close.
- Dropdowns that do not open.
- Search fields that do not filter.
- Filters that return incorrect results.
- Pagination that does not change data.
- Delete buttons that do not delete.
- Save buttons that do not persist changes.
- Buttons that trigger duplicate requests.
- Actions that fail silently.

Do not simply mark a button as working because it can be clicked. Verify its complete expected behavior.

# 5. END-TO-END WORKFLOW TESTING

Test complete workflows using connected test accounts.

### Workflow 1: Farmer to Buyer to Driver

1. Create a test Farmer account.
2. Complete farmer onboarding.
3. Have Admin review and approve the farmer.
4. Log in as the farmer.
5. Create a test agricultural product.
6. Log in as a Buyer.
7. Browse and find the product.
8. Place an order.
9. Verify that the order is stored correctly.
10. Verify that the farmer can see the order.
11. Process the order through the supported workflow.
12. Assign or make the delivery available to a test Driver according to the existing implementation.
13. Log in as the Driver.
14. Complete the delivery workflow.
15. Verify that the buyer can see the updated order status.
16. Verify payment records where applicable.
17. Verify that the order is correctly marked completed.
18. Submit a review if supported.

### Workflow 2: Admin Verification

1. Register a new Farmer.
2. Submit verification information.
3. Log in as Admin.
4. Open the verification queue.
5. Review the application.
6. Approve or reject it.
7. Verify the result in the Farmer account.
8. Verify notifications and database records.

### Workflow 3: Dispute Resolution

1. Create a valid test order.
2. Trigger a supported dispute scenario.
3. Log in as Admin.
4. Open the dispute.
5. Review its details.
6. Resolve or reject it.
7. Verify the updated status and history.
8. Verify the result in the related user account.

### Workflow 4: Superadmin and Admin Permissions

1. Log in as Superadmin.
2. Perform an authorized administrative action.
3. Verify that it succeeds.
4. Log in as Admin.
5. Attempt the same action.
6. Verify that access is denied if the action is Superadmin-only.
7. Attempt restricted API access directly.
8. Verify backend authorization, not just frontend visibility.

# 6. SECURITY TESTING

Test the following security areas:

- Authentication.
- Authorization.
- Role-based access control.
- Protected API endpoints.
- Direct URL access.
- Session expiration.
- Logout and session invalidation.
- Password validation.
- Input validation.
- SQL injection protection.
- Cross-site scripting protection.
- CSRF protection where applicable.
- Rate limiting.
- Sensitive information exposure.
- Unauthorized account modification.
- Privilege escalation.
- IDOR vulnerabilities.
- File upload validation.
- Secure cookie configuration.

Test all five roles against protected routes.

IMPORTANT:
Do not expose passwords, access tokens, refresh tokens, database credentials, or private user information in the report.

Do not test destructive attacks against production services.

# 7. FRONTEND AND USER EXPERIENCE TESTING

Test the application on:

- Desktop screens.
- Laptop screens.
- Tablet screens.
- Mobile screens.

Verify:

- Responsive layouts.
- Navigation.
- Sidebar behavior.
- Header behavior.
- Tables.
- Forms.
- Modals.
- Loading states.
- Empty states.
- Error messages.
- Success notifications.
- Image loading.
- Broken links.
- Accessibility basics.
- Consistent design across dashboards.

Ensure Admin and Superadmin pages use the existing project's design system and remain visually consistent with other dashboards.

# 8. AUTOMATED TESTING

Use the testing tools already available in the project.

Inspect and use existing configurations before installing new dependencies.

Where appropriate, use:

- Jest or Vitest for unit and integration testing.
- Supertest for backend API testing.
- Playwright for end-to-end browser testing.
- Existing TypeScript and lint commands.
- Prisma/database test utilities.

Create or improve tests for:

- Authentication.
- Role permissions.
- API endpoints.
- CRUD operations.
- Admin actions.
- Superadmin actions.
- Order workflows.
- Delivery workflows.
- Verification workflows.
- Dispute workflows.

Use a separate test database and isolated test accounts.

Do not run automated tests that delete, reset, or overwrite production data.

Run the actual available commands from package.json and record their results.

# 9. BUG CLASSIFICATION

Classify every discovered issue:

- **CRITICAL:** Security vulnerability, data loss, unauthorized privilege access, or major application failure.
- **HIGH:** Important functionality is broken or a core workflow cannot be completed.
- **MEDIUM:** A feature works incorrectly but has a workaround.
- **LOW:** Minor UI, usability, or validation issue.

For every bug, record:

- Bug ID.
- Affected role.
- Affected page or feature.
- Description.
- Steps to reproduce.
- Expected result.
- Actual result.
- Severity.
- Root cause.
- Recommended fix.
- Fix status.
- Retest result.

# 10. FIXING REQUIREMENTS

After completing the initial testing:

1. Fix confirmed bugs where it is safe to do so.
2. Prioritize Critical and High issues.
3. Preserve the existing architecture and coding conventions.
4. Do not change unrelated features.
5. Do not remove existing functionality to make tests pass.
6. Do not use mock data to hide real backend problems.
7. Do not bypass authentication or authorization.
8. Do not weaken validation or security checks.
9. Do not silently change the database schema.
10. Create database migrations only when genuinely required and after reviewing the impact.
11. Avoid modifying other team members' work.
12. Retest every fix.
13. Run regression tests after changes.

If a fix requires a potentially breaking database or API change, explain the impact and request approval before proceeding.

# 11. FINAL TESTING REPORT

After testing, create a professional report named:

**AGRIMARKET_FULL_SYSTEM_QA_REPORT.md**

The report must include:

## A. Executive Summary
- Project name.
- Testing date.
- Testing environment.
- Overall testing result.
- General application health.

## B. System Overview
- Frontend.
- Backend.
- Database.
- Authentication.
- User roles.

## C. Testing Scope
List every tested module and feature.

## D. Role-Based Testing Results
Provide separate results for:
- Buyer.
- Farmer.
- Driver/Delivery Worker.
- Admin.
- Superadmin.

## E. Button and UI Testing Results
Provide a detailed inventory of interactive elements tested, grouped by page and role.

## F. End-to-End Workflow Results
Document each complete workflow and its result.

## G. API and Database Testing
List tested API endpoints, HTTP results, validation behavior, and database verification.

## H. Security Audit Results
Document authorization, authentication, and other security checks.

## I. Responsive Testing Results
Document screen sizes and layout results.

## J. Automated Test Results
Include:
- Total tests.
- Passed tests.
- Failed tests.
- Skipped tests.
- Test coverage where available.
- Build and TypeScript results.

## K. Bugs and Issues
Include the complete bug register with severity and fix status.

## L. Fixes Implemented
Explain every change made, the affected files, and retest results.

## M. Remaining Issues
List anything not tested, blocked, incomplete, or requiring manual verification.

## N. Final Verdict
Choose one:
- PASS — Ready for release.
- PASS WITH WARNINGS — Usable, but some issues remain.
- FAIL — Critical or major issues prevent release.

Never claim that the project is fully tested if some features could not be tested.

# 12. REQUIRED ADDITIONAL OUTPUTS

Create the following files where practical:

1. `AGRIMARKET_FULL_SYSTEM_QA_REPORT.md` — Full testing report.
2. `AGRIMARKET_TEST_CASES.md` — Detailed test cases and expected results.
3. `AGRIMARKET_BUG_REGISTER.md` — All discovered bugs and their status.
4. Automated test files for newly covered functionality.
5. `AGRIMARKET_TEST_EXECUTION_SUMMARY.md` — Short summary of the actual test run.

# 13. FINAL INSTRUCTIONS

Work systematically, not randomly.

Follow this sequence:

PHASE 1: Project inspection and feature inventory.

PHASE 2: Testing strategy and test case preparation.

PHASE 3: Individual role testing.

PHASE 4: Admin and Superadmin exhaustive testing.

PHASE 5: Complete end-to-end workflow testing.

PHASE 6: Security, API, database, and responsive testing.

PHASE 7: Bug identification and classification.

PHASE 8: Safe bug fixing.

PHASE 9: Regression testing.

PHASE 10: Generate the complete QA report.

Do not stop after inspecting the code. Execute the tests and interact with the application wherever the environment permits.

If the application cannot be started because of missing environment variables, database access, unavailable services, or missing test accounts, clearly document the blockers and provide the exact steps needed to continue.

Do not invent test results. Do not mark untested features as passed.

At the end, provide:

1. A summary of what works.
2. A summary of what is broken.
3. A list of critical and high-priority issues.
4. A list of fixes completed.
5. A list of features still needing testing.
6. The location of every generated report and test file.
7. A clear final release-readiness verdict.

**The most important requirement: Verify that the complete AgriMarket application works as one integrated system, especially the interactions between Farmers, Buyers, Drivers, Admins, and Superadmins.**