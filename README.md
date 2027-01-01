# 🚗 Auto Repair Log

> 🚀 **[Open the live app](https://autorepairlog.com)**

![Auto Repair Log](public/AutoRepairLog_Screen.jpg)

> **Track your Auto records, manage maintenance and repair schedules all in one organized dashboard. Stay ahead with a clear view of upcoming service needs.**

Auto Repair Log helps organize maintenance history and estimate future service needs. Estimates depend on the records provided.

By combining historical records with mileage-based and calendar-based estimates, the application helps users:

- Keep vehicle records organized.
- Plan maintenance ahead of time.
- Reduce missed service intervals.
- Monitor repair and maintenance expenses.
- Keep documentation for warranty and resale purposes.

## ✨ Features

### 🔧 Maintenance & Repairs

- Track maintenance and repair history.
- Manage service schedules and recurring maintenance intervals.
- Optionally classify a service as Inspect, Replace, or Service. Add the `service_type` column
  from [Service.sql](src/sql/Schema/Service.sql) to the database before deploying this app version.
- Record service costs and summarize repair expenses.
- Each service order entry starts with the selected service's type (or Inspect if unset); the type
  can be changed for that entry. Deploy
  [service-log-service-type.sql](src/sql/service-log-service-type.sql) before deploying the app.
- Access maintenance records for future reference or vehicle resale.
- Attach invoices or warranty documents to service orders as PDF or image files.
- Dictate notes in supported browsers using the microphone. Dictated text is appended to existing
  notes; browser speech recognition may send audio to the browser provider for processing.

### 📅 Scheduling & Predictions

- Estimate upcoming maintenance based on mileage accumulation.
- Predict service dates using mileage and calendar-based intervals.
- Identify overdue, upcoming, and completed maintenance.
- Open a nonempty vehicle service badge to see due-service details and matching service history
  from active orders for that vehicle. History matches service names exactly.
- Other screens can reuse `AutoServiceDueDialog` with `v-model`, `auto-id`, `label`, and a
  `services` array of predicted services (including `service_id` and `name`).
- Configure mileage-based and time-based service intervals.
- Manage reusable maintenance schedule templates.

### 🚘 Vehicle Management

- Maintain records for multiple vehicles.
- Apply [the owner-association migration](supabase/migrations/20261217000000_sync_profile_auto_owner.sql)
  followed by [the access migration](supabase/migrations/20261217010000_profile_auto_access.sql)
  and [the dependency-removal migration](supabase/migrations/20261217020000_remove_auto_profile_dependencies.sql)
  together with this app version. Once the app is deployed and verified, apply
  [the column-removal migration](supabase/migrations/20261217030000_drop_auto_profile_id.sql).
  It removes the legacy `auto.profile_id` values; ownership is maintained in `profile_auto`.
  The drop fails if tracked database objects still depend on the column. Check external clients
  and dynamically generated SQL separately before applying it.
- Track vehicle mileage history and driving-rate trends.
- When adding fuel, prefill prior mileage from the preceding fuel log. If intervening logs lack
  mileage, estimate it using the last recorded mileage, its MPG, and gallons from the
  intervening logs (excluding the mileage-bearing log), rounded to the nearest mile. Missing data
  is reported so prior mileage can be entered manually; if no fuel mileage exists, mileage history
  is used instead.
- When saving a fuel log with prior mileage and gallons but no mileage, estimate mileage using
  the most recent earlier fuel log with an MPG value. The estimate is rounded to a whole mile
  and saved as mileage; a notice is shown before saving. If no earlier MPG is available, the
  log can still be saved without mileage and a warning is shown.
- Organize maintenance schedules by vehicle.
- Support manufacturer-specific maintenance recommendations.
- Apply [the auto-deactivation migration](supabase/migrations/20261217050000_revoke_shared_auto_access_on_deactivate.sql)
  after the access and pending-access migrations. It installs the function used by Delete Auto,
  which clears default-auto selections and revokes shared access when an auto is deactivated.
- Administrators can use Manage Autos in the navigation drawer to manage all autos, including
  inactive records, and permanently delete them after confirmation. Deploy
  [admin-delete-auto.sql](src/sql/admin-delete-auto.sql) after the
  access and cascade migrations. Deletion clears matching default-auto selections and
  removes dependent database records; stored photos and invoices require separate cleanup.

### 📊 Insights & Reporting

- View maintenance status through dashboard summaries.
- Review historical maintenance and upcoming service requirements.
- Analyze service costs and repair expenses.
- Export fuel and service records as CSV or PDF when Dashboard is available.
- Autos with fuel log entries can use Dashboard Costs and Exports without a maintenance schedule.

### 🔔 Reminders & Notifications

- Review estimated service intervals in Dashboard Reminders.
- Select a reminder chart title to see service details and matching vehicle service history.
- Receive in-app notifications for past-due services when maintenance tracking and in-app
  notifications are enabled and the service permits notifications.

### ⚙️ Profile preferences and sharing

- In Getting started, choose fuel tracking, inspections and repairs, or both (the default), and
  save the choice to complete the tracking preferences step. Deploy
  [tracking-preferences-confirmation.sql](src/sql/tracking-preferences-confirmation.sql) before
  deploying the app; existing profiles must also confirm their choice.
- After sign-in, an incomplete checklist opens automatically. Getting Started also remains available
  from the navigation menu so the checklist can be revisited.
- In Getting Started, Review Services lists scheduled services missing last-service details and
  opens the last-service editor for a selected vehicle.
- Acknowledging the Getting Started disclaimer saves that acknowledgment to the user's profile.
- Turn fuel tracking and maintenance tracking on or off in Profile. Disabling maintenance tracking
  hides its pages and Dashboard Reminders and stops maintenance notifications; disabling fuel tracking
  hides Fuel navigation.
- Owners can use Manage auto access in Profile to grant verified users owner, editor, or viewer
  access per auto. Multiple owners are supported; deleting any owner's profile deletes that auto.
  Editors and viewers can see shared autos and their own access level there, but only owners can
  manage access.
  Apply [the pending-access migration](supabase/migrations/20261217040000_pending_auto_access.sql)
  with this app version to grant access to an email before its account and profile exist. Access
  becomes active after email verification and profile creation; no invitation email is sent.
  Pending owners do not count as existing owners until claimed. Existing reciprocal profile shares
  are not converted and must be granted again.
- The access migration replaces profile and vehicle-table policies; review other existing storage policies
  before deployment because permissive policies can override its restrictions. Do not reapply the
  older schema scripts, profile-sharing policies, or owner-sync migration after the access migration.
  Do not reapply the access migration after the dependency-removal migration, or the
  dependency-removal migration after the column is removed.
- Deploy [profile-auto-cascade.sql](src/sql/profile-auto-cascade.sql) to configure cascading hard
  deletes for dependent database records after the access migration. Profile deletion removes autos
  through their owner associations. These rules also apply when
  deleting an auto or its dependent records directly; the app normally deactivates autos instead.
  Photo and invoice storage objects are not deleted by these database cascades and require separate
  cleanup.

## Screenshots

### Customize the features you use.

[Customize the features that matter to you: Fuel Log, Service Log, or both.](public/ScreenShots/Profile-preferences.png)

### Share vehicle details with others

[Control who has access to your vehicles. Viewers can view vehicle information, Editors can add and modify information, and Owners have full control, including managing access and removing vehicles](public/ScreenShots/Profile-shareWithOtherUsers.png)

### Autos and service badges

![Autos and service badges](public/ScreenShots/AutoAndBadges.jpg)

### Auto details

![Auto details](public/ScreenShots/AutoDetails.jpg)

### Service reminders

![Service reminders](public/ScreenShots/ServiceReminders.jpg)

### Service schedule

![Service schedule](public/ScreenShots/ServiceSchedule.jpg)

### Cost reports and data exports

![Cost reports and data exports](public/ScreenShots/Reports.jpg)
