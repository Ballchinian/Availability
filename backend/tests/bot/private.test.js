import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MessageFlags, MessageFlagsBitField } from 'discord.js';

const { replyAlone } = await import('../../src/bot/private.js');

let screen;
let nextUser = 0;
let person;

beforeEach(() => {
    screen = new Set();
    person = `person${nextUser++}`;
});

function press(label, { userId = person, guildId = 'g1', sending = Promise.resolve() } = {}) {
    return {
        guildId,
        user: { id: userId },
        reply: vi.fn(async () => {
            await sending;
            screen.add(label);
        }),
        deleteReply: vi.fn(async () => {
            if (!screen.delete(label)) throw new Error('Unknown Message');
        })
    };
}

const settled = (...labels) => vi.waitFor(() => expect([...screen].sort()).toEqual(labels.sort()));

describe('replyAlone', () => {
    it('sends what it was given, privately', async () => {
        const only = press('only');
        await replyAlone(only, { content: 'Hello' });

        const sent = only.reply.mock.calls[0][0];
        expect(sent.content).toBe('Hello');
        expect(new MessageFlagsBitField(sent.flags).has(MessageFlags.Ephemeral)).toBe(true);
        await settled('only');
    });

    it('leaves one reply on screen however many times someone presses', async () => {
        for (const label of ['first', 'second', 'third']) {
            await replyAlone(press(label), { content: label });
            await settled(label);
        }
    });

    it('leaves one reply when the second press lands before the first reply is out', async () => {
        let release;
        const sending = new Promise((resolve) => (release = resolve));
        const both = [
            replyAlone(press('first', { sending }), { content: 'first' }),
            replyAlone(press('second'), { content: 'second' })
        ];
        release();
        await Promise.all(both);
        await settled('second');
    });

    it('removes the earlier reply when the next press is in another server', async () => {
        await replyAlone(press('here'), { content: 'here' });
        await replyAlone(press('there', { guildId: 'g2' }), { content: 'there' });
        await settled('there');
    });

    it("never touches another person's reply", async () => {
        const theirs = press('theirs', { userId: 'someone else' });
        await replyAlone(theirs, { content: 'theirs' });
        await replyAlone(press('first'), { content: 'first' });
        await replyAlone(press('second'), { content: 'second' });

        await settled('second', 'theirs');
        expect(theirs.deleteReply).not.toHaveBeenCalled();
    });

    it('still sends the new reply when the old one can no longer be removed', async () => {
        const old = press('old');
        let tries = 0;
        //A vi.fn that rejects hides the unhandled rejection this is here to catch
        old.deleteReply = async () => {
            tries++;
            throw new Error('Invalid Webhook Token');
        };
        await replyAlone(old, { content: 'old' });
        await replyAlone(press('new'), { content: 'new' });

        expect(tries).toBe(1);
        await settled('new', 'old');

        await replyAlone(press('newer'), { content: 'newer' });
        await settled('newer', 'old');
    });

    it('does not hold the new reply up for a removal that never finishes', async () => {
        const old = press('old');
        old.deleteReply = vi.fn(() => new Promise(() => {}));
        await replyAlone(old, { content: 'old' });

        const next = press('new');
        replyAlone(next, { content: 'new' });
        await vi.waitFor(() => expect(next.reply).toHaveBeenCalledTimes(1));
    });
});
