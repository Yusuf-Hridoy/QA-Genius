"""Does a sentence end in the thing working, or in it being turned away?

One question, asked by the criteria reader, by the test reader and by the
risk desk, so all three have to answer it the same way. It lives on its own
because the risk desk cannot import the review without importing itself.

The hard half is the negative. "No discount is applied" ends in a word that
means yes, and reading it as a yes turned a criterion written for the
shoppers who are turned away into the rule for the ones who are served.
"""

from __future__ import annotations

import re

from qagenius.shadow_qa.detect import mentions, phrase_pattern

_REFUSES = (
    "reject", "rejects", "rejected", "refuse", "refuses", "refused",
    "declined", "denied", "blocked", "not allowed", "not accepted",
    "too large", "too big", "too long", "too many", "error",
)



# What a case, or a criterion, says it expects to happen.
_EXPECTS_YES = (
    "accepted", "accept", "accepts", "saved", "saves", "succeeds", "succeed",
    "successful", "success", "uploaded", "uploads", "allowed", "shown",
    "created", "goes through", "applied", "applies", "works", "work",
)
_EXPECTS_NO = _REFUSES + (
    "fails", "failure", "message about", "not saved",
    # A message that names a requirement the shopper did not meet is a
    # refusal, however politely it is worded.
    "requires", "not valid",
)
# Words that turn the yes-word after them into its opposite. "No discount is
# applied" ends in "applied" and means the discount was refused, which is how
# a criterion written from the refusing side was read as the accepting one.
_NEGATORS = (
    "no", "not", "never", "nothing", "none", "cannot", "can't", "won't",
    "isn't", "aren't", "wasn't", "weren't", "doesn't", "don't", "didn't",
)
# Where one clause of a sentence ends and the next begins, Gherkin keywords
# included: "Given a subtotal over $20.00 When ..." is two clauses with no
# punctuation between them.
_CLAUSE_BREAK = re.compile(
    r"[,;:.]|\b(?:given|when|then|and|but|while|because|so)\b",
    re.IGNORECASE,
)
# Words a refusal message uses: the shopper is told what they did not meet.
_REFUSAL_WORDS = (
    "requires", "require", "must", "not valid", "invalid", "expired",
    "only", "cannot", "can't", "too", "at least", "over $",
)
# A message the page shows, quoted or introduced with a colon.
_SHOWN_MESSAGE = re.compile(
    r'\bshows?\s*(?::\s*(?P<plain>[^.\u201d"]+)|["\u201c](?P<quoted>[^"\u201d]+))',
    re.IGNORECASE,
)


def _clause_before(text: str, where: int) -> str:
    """The words in front of this spot, back to the start of its clause."""
    said = str(text or "")[:where]
    breaks = list(_CLAUSE_BREAK.finditer(said))
    return said[breaks[-1].end():] if breaks else said


def _negated_yes(sentence: str, word: str) -> bool:
    """Is every use of this yes-word turned into a refusal by a negative?

    "No discount is applied" and "the coupon is not applied" both end in a
    yes-word. Reading them as a yes made a criterion written for the shoppers
    who are turned away look like the rule for the ones who are served.
    """
    found = False
    for one in phrase_pattern(word).finditer(str(sentence or "")):
        found = True
        before = _clause_before(sentence, one.start())
        if not any(mentions(before, negative) for negative in _NEGATORS):
            return False
    return found


def shows_a_refusal(sentence: str) -> bool:
    """Does this sentence show the shopper a message saying why they were turned away?"""
    for found in _SHOWN_MESSAGE.finditer(str(sentence or "")):
        message = found.group("plain") or found.group("quoted") or ""
        lowered = message.lower()
        if any(word in lowered for word in _REFUSAL_WORDS):
            return True
    return False


def expects_in(sentence: str) -> str:
    """Does this sentence expect the thing to go through, or be turned away?"""
    said = str(sentence or "")
    negated = {
        word for word in _EXPECTS_YES
        if mentions(said, word) and _negated_yes(said, word)
    }
    yes = any(
        mentions(said, word) for word in _EXPECTS_YES if word not in negated
    )
    no = (
        bool(negated)
        or any(mentions(said, word) for word in _EXPECTS_NO)
        or shows_a_refusal(said)
    )
    if yes and not no:
        return "accepted"
    if no and not yes:
        return "refused"
    return ""
