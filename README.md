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

### 🚘 Vehicle Management

- Track maintenance and repair history.
- Manage service schedules and recurring maintenance intervals.
- Record service costs and summarize repair expenses.
- Each service order entry starts with the selected service's type (or Inspect if unset); the type
  can be changed for that entry. Deploy
  [service-log-service-type.sql](src/sql/service-log-service-type.sql) before deploying the app.
- Access maintenance records for future reference or vehicle resale.
- Attach invoices or warranty documents to service orders as PDF or image files.
- Dictate notes in supported browsers using the microphone.

### 📅 Scheduling & Predictions

- Estimate upcoming maintenance based on mileage accumulation.
- Predict service dates using mileage and calendar-based intervals.
- Identify overdue, upcoming, and completed maintenance.
- Review estimated service intervals in Dashboard Reminders.

### 📊 Insights & Reporting

- View maintenance status through dashboard summaries.
- Review historical maintenance and upcoming service requirements.
- Analyze service costs and repair expenses.
- Export fuel and service records as CSV or PDF when Dashboard is available.

### ⚙️ Profile preferences and sharing

### Customize the features you use.

-- Customize the features that matter to you: Fuel Log, Service Log, or both.

<p align="center">
  <img src="public/ScreenShots/Profile-preferences.png" alt="Customize features">
</p>

### Share vehicle details with others

- Control who has access to your vehicles. Viewers can view vehicle information, Editors can add and modify information, and Owners have full control, including managing access and removing vehicles
<p align="center">
  <img src="public/ScreenShots/Profile-shareWithOtherUsers.png">
</p>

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
