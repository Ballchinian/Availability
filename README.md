# Availability

Availability helps a group of friends on Discord find a day they can all make. Someone picks the dates and who to invite, everyone marks the days they are free, and the best days show up in colour on one shared calendar. A bot does the asking inside Discord, so nobody has to chase people.

**Live site:** [availabilityspreadsheet.netlify.app](https://availabilityspreadsheet.netlify.app)

![A plan's calendar for January, titled Everyone's days. Each day shows how many people are free and how many hours they share. Saturday the 23rd stands out in green, with six people free all day.](docs/everyones-days.png)

## Features

- **Start a plan.** Choose a range of dates, the days of the week that suit and who to invite. If the day is already decided, skip the asking and just announce it.
- **Fill in your days.** Drag across a calendar to mark when you are free, and narrow any day down to certain hours. Your calendar is saved, so the next plan starts already filled in.
- **Answer from Discord.** Buttons and a tick list let people reply without opening the site.
- **Pick the day.** A plan's overview shows who has answered and which days work. A slider sets how many people you are willing to leave out.
- **See all your plans.** One page lists everything you are part of, with a button for whatever each plan needs from you next.
- **Change a plan.** Before you save, you see every message the change will send and who gets it.
- **Repeat a plan.** It can come round again every week, every two weeks or every four.
- **Add or remove people in Discord.** Each plan has its own private thread. Joining the thread puts you on the plan, and leaving it takes you off.

## Findings

**The day with the most people free is not always the best one.** Six people can be free on the same day and never at the same time. So each day is coloured by how many hours the group shares. If you are willing to leave someone out, it looks for the person whose absence frees up the most time.

**A mistake can be fixed without bothering everyone.** Discord alerts people to a new message, but not to an edited one. The bot remembers the messages it has sent for a plan and corrects them where they are, so a wrong time can be put right without a second round of alerts. There is a short page on [how a plan's messages work](backend/src/bot/plans/README.md).

**Big groups broke the announcements.** Discord limits how long a message can be. Naming everyone in one post failed at about 55 people, and the private messages waiting behind it never went out. Now the private messages go first, and the post names only the people they could not reach, split over several posts if needed.

**"Free at 8" means different things in different countries.** Everyone's hours are kept as they wrote them, and only lined up on one clock when the group is compared. Clock changes and people in other countries are then handled in one place.

**Red and green were the wrong colours.** Some people cannot tell them apart. The calendar now runs from dark purple to light green, so the better days are also the lighter ones and can be picked out by brightness alone.

## Tech stack

- **Svelte:** the website
- **Node.js and Express:** the server behind it
- **discord.js:** the Discord bot
- **MongoDB:** stores plans and calendars
- **Netlify and Railway:** host the website, and the bot and server

## What I learnt

What I struggled with most was the design. I kept redoing the menus as I realised what people would want, then going back to redesign them, then realising it was a poor user journey. Next time I will sketch the user journey and try it on a few people before building the menus.

I also learnt that people don't want to use something that feels overwhelming. Cutting down the comments and components, and making the interface speak for itself, is really important.
