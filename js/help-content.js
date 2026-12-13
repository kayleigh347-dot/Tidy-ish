/* Contextual Help: presentation only; no task or household writes. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TidyHelp=api;})(globalThis,function(){'use strict';
const topics=Object.freeze({
  "home": [
    "Home",
    "Tap a room to open its tasks. Room meters show cleanliness, with full meaning spotless. What should I do? offers suggestions, not instructions. The Home cleaning clock records overall cleaning separately from task timers. Cleaning time is saved on this device. Overlapping task timers are not added again. Collected items remain active until genuinely put away.",
    "Return and sorting tasks stay active until genuinely completed.",
    "Separate from task timers · saved on this device"
  ],
  "room-tasks": [
    "Room tasks",
    "Add tasks, choose I’m on it! for Doing Now, tap a task name to show its subtasks, or use the spanner to edit. Compact and Detailed change the view. Drag to reorder. Completed tasks appear at the bottom with Undo. Room mess meters show cleanliness, not a judgment. Adjust mess level calibrates without changing tasks. The elapsed meter uses a seven-day scale, not a cleanliness score.",
    "7-day scale · not a cleanliness score",
    "Open the task timer to edit your estimate, start, pause, continue, or finish and save elapsed time. See Task timers for alarm details."
  ],
  "room-saved": [
    "Room saved tasks",
    "Choose a saved task to add it to the room. Select several for bulk actions. The spanner edits the saved definition. Needs attention uses last whole-task completion, frequency and priority; it does not create schedules. Recently completed tasks move down within their subsection.",
    "Needs attention uses last whole-task completion, saved frequency and priority. Recently completed tasks move down within each subsection. No new schedules are created.",
    "Select tasks for bulk actions. Tap a name to choose and add one task, or the spanner to edit."
  ],
  "room-side": [
    "Room side tasks",
    "Side tasks belong to their own list. Add, edit, drag or complete them using ordinary task controls."
  ],
  "room-homeless": [
    "Homeless",
    "Record items without a home, or tasks that do not have a room. Assign them a location when you find one."
  ],
  "doing-doing": [
    "Doing Now",
    "Choose tasks using I’m on it!; Not on it removes only the selection. Tasks remain in their original lists. Compact or Detailed changes the view. Completed tasks appear below active and paused tasks, with Undo."
  ],
  "doing-attention": [
    "Needs Done",
    "Only manually selected tasks appear here. Choose existing tasks or add a new task from this tab. Priority does not add tasks. Removing a selection does not delete the task."
  ],
  "doing-seasonal": [
    "Doing Now: Seasonal",
    "Active seasonal tasks are grouped by occasion. Completed and paused seasonal tasks remain in this tab. Manage occasions opens the Seasonal editor."
  ],
  "laundry": [
    "Laundry",
    "Home, Laundry and Doing Now use the same saved loads. Put a load on starts washing; Put out or Dryer chooses drying. Done it! completes putting away. Undo last step affects only that load. Pause reminders affects the selected load only. Uniform returns weekly on Saturday.",
    "The ready message appears after two hours. While this browser page is open, optional browser notifications can remind you every hour until transfer. If Android Automate already sends laundry alerts, leave browser notifications disabled to avoid duplicate alerts. Browser notifications cannot guarantee reminders when the page is closed."
  ],
  "laundry-settings": [
    "Laundry setup & editing",
    "Edit the standard steps, uniform routine and custom cycles. Custom definitions are device-local; started loads and progress can sync. Each started load keeps its own step snapshot.",
    "Custom cycle definitions stay on this device. Started loads and their progress sync with your selected household; each load keeps its own step snapshot."
  ],
  "side": [
    "Side tasks",
    "Use the tabs to organise side tasks. Add and drag tasks, collapse room groups, and use Undo below completed tasks."
  ],
  "focus-hub": [
    "Focus",
    "Choose a room or Doing Now. Room Focus offers Clear the Way first or Skip to choose tasks. Doing Now Focus uses selected tasks across rooms."
  ],
  "focus": [
    "Room Focus",
    "Choose available room tasks manually or by time or amount. Resume or edit a saved session. Changing a selection does not delete or complete tasks. Finish for now keeps unfinished work; Add Tasks uses ordinary choices, including floor tasks."
  ],
  "clearway": [
    "Clear the Way",
    "Clear the Way is not timed. Follow the selected checklist, then choose Focus tasks. Collected-item tasks remain active until actually returned or sorted."
  ],
  "doing-focus": [
    "Doing Now Focus",
    "Choose from selected Doing Now tasks across rooms. Change the selection without deleting tasks. Use ordinary task timers and completion controls."
  ],
  "calendar-plan": [
    "Calendar",
    "One calendar shows plans, completed tasks, appointments and day symbols. Tap a date to see its details. Move selected planned tasks to another date or correct the dates of selected completions. Add extra completed tasks in batches by room; no timer is invented. Choose a day symbol to mark appointments, rest days and other activities.",
    "Select a past day to add an activity symbol. The legend identifies Occasional, Seasonal, Birthday and Appointment items.",
    "View daily completions and points, room portraits, rest days and personal symbols. Personal symbols add no cleaning points. Rest counts towards momentum. Activity notes sync with the household when connected.",
    "Activity notes sync with the household when sync is connected.",
    "Small wins, slow days, and life in between.",
    "Rest counts towards momentum. Only recorded tasks earn points.",
    "An earned monthly star is retained even if recorded coverage later changes."
  ],
  "data-day": [
    "Daily Task Data",
    "Choose a date, view task time and the separate cleaning clock. Tap chart sections to see supporting records.",
    "This day’s part of the selected session. Task records matched by member and original check-off or timer time, not proof of device. Paused time is excluded from the clock. Recorded task durations are not clipped or added to clock time. Ambiguous records stay in Whole day.",
    "Recorded timers first. Estimates use original check-off times. On clocked days, only active cleaning time is used. On unclocked days, gaps between check-offs are estimates; the first group has no known start. Close check-offs split the remaining time evenly. Moving a completion to another date does not invent clock time on that date. Clock time is not added again."
  ],
  "data-overview": [
    "Task Data: Overview",
    "Filter by date, room, member or task. Switch between completions, rooms and members. Tap chart segments to open matching history. Missing records are unknown, not zero.",
    "Charts show completion counts and points. Missing records do not mean zero activity.",
    "Totals include archived whole months. Charts show individual dated records; see the archived monthly breakdown.",
    "Monthly summaries have no individual dates or Undo. Only whole months inside these filters are included in the archived totals."
  ],
  "data-history": [
    "Task Data: History",
    "View completion records, change dates or credited person, and use available exact Undo. Correcting the date does not rewrite original timer history.",
    "Completion dates follow the corrected UK calendar day. Undo removes one selected completion.",
    "Choose from displayed records. Show more to include older ones.",
    "Monthly summaries have no individual dates or Undo. Only whole months inside the filters count in the archived totals."
  ],
  "data-task-times": [
    "Task Data: Task Times",
    "View personal timer records, learned times and task history. Parent timers belong to the parent. Actual records and estimates are labelled separately.",
    "Combined lifetime history. Original task records remain below for reference; totals are not added twice.",
    "Grouped by the latest corrected completion date, or task creation date when there is no completion. History remains available.",
    "Only your own timed attempts and notes are shown. Parent timers stay with the parent Task.",
    "Sort within each group using the selected date range. Parent counts can include subtasks; these rows are not additive totals. Merged saved-task history below is a separate lifetime view.",
    "Timer records without a current task remain available. Load more to see older entries.",
    "Totals include archived whole months; monthly summaries have no individual dates or Undo. Individual dated records appear in the charts."
  ],
  "data-daybook": [
    "Daily Log",
    "Record plans, activities, distractions and work time for a selected date. Save a plan snapshot to preserve it when the task list changes.",
    "Save a copy of the plan to keep it unchanged when the task list changes later.",
    "Task bars use the greater of individual completions or your manual task total. Unspecified completions are shown separately below."
  ],
  "organiser-shopping": [
    "Shopping",
    "Add items, edit notes, check off or drag to reorder. These lists can sync with your household. They do not affect points or cleaning time.",
    "Shared with your household when connected. These lists do not affect task points or cleaning time."
  ],
  "organiser-errands": [
    "Errands",
    "Add errands with optional date, person, location and reminder. Check off or reorder. These lists can sync with your household. They do not affect points or cleaning time.",
    "Organiser lists do not affect task points or cleaning time."
  ],
  "organiser-appointments": [
    "Appointments",
    "Add dated appointments with start and end times. Appointments appear on Calendar. Reminders start on the selected date; entries can sync with your household.",
    "Organiser lists do not affect task points or cleaning time."
  ],
  "locations": [
    "Where Does This Live?",
    "Create named areas in rooms to record item locations. Search to find items. Move or return items using their location controls."
  ],
  "grind-cat": [
    "Cat Tray",
    "Use the Cat Tray care page or the Upstairs Landing task. The same regular task supports the timer, Focus, Doing Now and history. Care reminder preferences are stored in this browser; completion history can sync."
  ],
  "grind-aquatic": [
    "Fish, isopods and plants",
    "Edit care reminders or add your own care tasks. Reminder preferences are stored in this browser; completion history can sync."
  ],
  "grind-care": [
    "Pet & plant care",
    "Choose a care category, edit a task or move it to another category. Custom reminders have separate days until due and days between urgency levels. Care preferences are stored in this browser; completion history can sync.",
    "Edit care tasks or add your own reminders. Settings are saved in this browser; completion history can sync."
  ],
  "grind-often": [
    "Little & Often",
    "Use a quick counter for deliberately repeatable small tasks. Undo last reverses the selected recorded completion. Floor tasks are ordinary room tasks instead."
  ],
  "library-saved": [
    "Task Library: Saved",
    "Reusable task definitions can be added to rooms again. Remove a template without deleting its existing task occurrences or history."
  ],
  "library-custom": [
    "Task Library: Custom",
    "Unsaved custom entries stop appearing after 30 days. Remove hides the entry on this browser, not the actual task or history. Search existing tasks to find older entries.",
    "Ideas are never added automatically."
  ],
  "library-occasional": [
    "Occasional Essentials",
    "Choose jobs you actually want, and set your own dates. Suggestions are not deadlines. No automatic schedules or task imports.",
    "Suggested dates, not deadlines. Add a job to your task list when you want to do it."
  ],
  "library-seasonal": [
    "Task Library: Seasonal",
    "View saved seasonal jobs, including upcoming jobs, without changing dates. Manage all jobs or open Seasonal to manage occasions.",
    "All saved seasonal jobs, including upcoming ones. Dates and existing calendar settings are unchanged."
  ],
  "seasonal": [
    "Seasonal",
    "Create or edit occasions, choose tasks and set their start dates. Existing saved seasonal jobs remain in Task Library. An occasion can link tasks, gifts and people.",
    "Edit to configure task start dates and recurrence.",
    "Create or edit occasions, select tasks, and set their start dates.",
    "Your existing seasonal task groups remain in Task Library. These are not new occasion records."
  ],
  "gifts": [
    "Gift tracker",
    "Choose an occasion or recipient, add gifts, record purchases and wrapping. Budgets and prices are optional."
  ],
  "christmas-gifts": [
    "Christmas gifts",
    "Choose recipients and record gifts. Purchased and received gifts can appear in wrapping. Import screenshots only after reviewing detected items."
  ],
  "christmas-wrap": [
    "Wrapping",
    "Review gifts that need wrapping. Mark wrapped or use the other gift status tabs."
  ],
  "settings-backup": [
    "Backup & custom tasks",
    "Download a backup before restoring or changing household. Merge adds missing records; full restore replaces the local board after confirmation. Authentication is not exported.",
    "CSV: use title,room,sidequest,tools,notes columns. Match room name or ID; leave room blank for Homeless. Quote commas and newlines inside a value. Duplicates by title and room are skipped."
  ],
  "settings-household": [
    "Household & profile",
    "Sign in to your household, choose Sync now or Download latest household. Use the latest phone or its backup as the source only when explicitly restoring. Share invitation links privately. Verify that changes arrive on the other devices."
  ],
  "settings-preferences": [
    "Preferences",
    "Choose sounds, motion, Seasonal decorations and timer alarm. These are device preferences.",
    "Choose and preview the recorded instrument alarm for task and Focus timers on this device. Laundry uses this tone followed by a spoken reminder. Automatic app alarms are quiet 7pm–11am. Phone Clock alarms are controlled by your phone.",
    "Display preferences for this device. Tasks and countdowns are unchanged.",
    "Device reduced-motion settings also stop animation."
  ],
  "settings-rooms": [
    "Rooms & tools",
    "Manage rooms and available tools. Use the task editor to choose tools for a task."
  ],
  "settings-schedule": [
    "Schedule settings",
    "Manage only the occasional and seasonal dates you choose. Ordinary tasks are not automatically scheduled."
  ],
  "settings-about": [
    "About Tidy-ish",
    "Tidy-ish stores your tasks locally. Household sync is optional; check that it delivers changes across your devices. Back up before transferring or restoring data."
  ],
  "more": [
    "More",
    "Open the extra app areas, including organiser, Side Tasks, locations, gifts, Seasonal, Task Library, Laundry, care, backup and settings."
  ],
  "timers": [
    "Task timers",
    "Start timer counts down from your estimate, then counts up. Edit the estimate or enter time already worked. Pause or continue; Finish & save time records actual elapsed work. Finished? offers other recording choices. Automatic app alarms sound 11am–7pm while running; browser sleep may delay alarms. Running timers are discarded at 3am UK without recording time. Phone Clock alarms are controlled by the phone."
  ],
  "subtasks": [
    "Subtasks, completion & Undo",
    "Tap a task name to see subtasks. Each eligible leaf completion earns one point; the parent adds no extra point. Done em all asks before completing unfinished subtasks. Undo reverses the selected completion and points. Delete asks for confirmation."
  ]
});
const resolve=id=>Object.hasOwn(topics,id)?id:'home';
function topicFor(s={}){
 const {route,tab,doingTab,libraryTab,settingsTab,dataView,organiserTab,grindSection,dataTaskId}=s;
 if(route==='room')return resolve('room-'+(tab||'tasks'));
 if(route==='doing')return doingTab==='laundry'?'laundry':resolve('doing-'+(doingTab||'doing'));
 if(route==='library')return resolve('library-'+(libraryTab||'saved'));
 if(route==='settings')return resolve('settings-'+(settingsTab||'backup'));
 if(route==='data')return resolve('data-'+(dataTaskId?'task-times':dataView||'overview'));
 if(route==='calendar')return 'calendar-plan';
 if(route==='organiser')return resolve('organiser-'+(organiserTab||'shopping'));
 if(route==='grind')return resolve('grind-'+(['fish','isopods','plants','custom'].includes(grindSection)?'care':grindSection||'cat'));
 if(route==='schedule')return 'library-occasional';
 if(route==='backup')return 'settings-backup';
 if(route==='manage')return 'settings-rooms';
 return resolve(route);
}
return Object.freeze({topics,resolve,topicFor});
});
