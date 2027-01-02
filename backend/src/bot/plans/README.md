# How a plan's messages work

A plan lives in Discord as a handful of messages that have to agree with each other, even after the day moves or a message is deleted. The database is what is true. Every message is built from it and can be rebuilt at any time.

## The messages

- **The pinned post** in the plan's thread. It says what the plan is and names who has answered and who hasn't. Once there is a day it holds the yes/no buttons.
- **One card per person**, sent as a DM. It says what the plan is now and where that person stands.

The database remembers the id of each one, so it can be found and corrected later.

## Telling people, or not

Discord alerts people to a new message and says nothing about an edited one. So there are two ways to change a card:

- **Something they need to know:** a new card is sent, then the old one is deleted. If Discord refuses the delete, the old card loses its buttons.
- **Anything else:** the card is edited where it is, and nobody is alerted.

DMs go out before the thread post, and the post names only the people whose DM failed. A card that can't be edited is never replaced with a new one, because that would alert them.

## Public and private plans

A private plan has a private thread, and being in the thread is what puts someone on the plan. A public plan has a public thread that people can read and chat in without being on the plan. They join by pressing Done on their days, or "I'm coming" once there is a day, and get no DM until there is news. Leaving the thread takes someone off either kind.

Whoever runs a public plan is told when everyone has answered, counting only the people picked for it. Discord can't turn one kind of thread into the other, so the choice is made once.

## Seeing who's interested first

Someone with no dates in mind can just ask who's interested. It has a thread, a pinned post and cards like a plan, but no dates. There is one button to press, nobody is reminded, and nobody is told when someone presses it. The post and the card of whoever runs it are edited to show the new names.

Whoever runs it can make it a plan, in the same thread. The people who were interested are put on it and get a new card. Anyone else who was asked has their old card edited to say so, and isn't alerted. They can still join from the thread, even a private one, because being there means they were asked.

## Keeping the start message in sight

Discord adds a line to the channel for each public thread, which would push the "Start a plan" message up. So each time one starts, the message is sent again at the bottom without alerting anyone, and the old one is deleted.

## Keeping the pinned post in sight

People are added to a new thread before the post goes up, because Discord writes a line for each of them and would bury it. When the day is set, moved or dropped, the post is sent again at the bottom of the thread and the old one is deleted.

Between those, answers edit it where it is. Discord limits edits, so answers that come within a few seconds share one. The post is only replaced outside of a day change when it has been deleted, or when Discord says it has been edited too often. Any other failed edit is left for the next one to put right, so there are never two.

## Ticking days in Discord

"Tick my days" opens a list, one calendar week at a time. In the thread it is a message only that person sees, and in a DM the card itself turns into the list and back.

Ticks are saved straight away, but a week only counts as answered once the person moves past it or presses Done on it. So someone who stops in week two is still down as having days left, not as busy for the rest. Pressing Done is what says they are in.

Days that already have hours set keep them. The list can only say free or not.

## Rounds

Each day a plan is set for has its own round number, and every yes/no button carries the number it was made with. When the day moves, a press on an old button no longer matches. It is refused with the day it was about, and nothing is saved.

The answers for the last few days a plan was on are kept. Moving back to one of them restores its round number and its answers, so its old buttons work again.

## Presses on an old card

If someone presses a button on a card that has been replaced, nothing is answered. That card is rewritten to show the plan as it is now and becomes their live card, and the other one is taken down.

## One change at a time

Messages are sent after the site has already replied, because a big plan takes a while. Each plan has a queue, and every job in it reads the plan again before it starts. A job that waited behind another never works from an old copy.
