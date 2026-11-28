"""Before a post goes to the community: does it look like it has a phone, an email or an address?

Only a warning («Σίγουρα θες να το μοιραστείς;»): the student decides. It is a simple check,
so it can miss things (e.g. a street name without «οδός» or a number), and the moderator still sees every post.
"""

import re

from app.content.rules import strip_accents

EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
# Digits with spaces, dashes or brackets between them. Dots and slashes are left out, so dates do not count.
PHONE = re.compile(r"(?<![\w,])(?:\+|00)?\d[\d \-()]{6,}\d(?![\w,])")
# After strip_accents: οδός/οδού/οδ., λεωφόρος/λεωφ., πλατεία/πλ. followed by a number soon after.
ADDRESS = re.compile(r"(?<!\w)(?:οδ(?:ος|ου|ο)?\.?|λεωφ(?:ορος|ορου|\.)|πλατει(?:α|ας)|πλ\.)\s+[^\d\n]{0,30}\d")
POSTCODE = re.compile(r"(?<!\w)τ\.?\s?κ\.?\s*\d{3}\s?\d{2}(?!\d)")

KINDS = ("τηλέφωνο", "email", "διεύθυνση")


def contact_details(text: str) -> list[str]:
    """What looks like contact details in the text, in the order of KINDS."""
    plain = strip_accents(text)
    found = []
    if any(10 <= len(re.sub(r"\D", "", m.group())) <= 15 for m in PHONE.finditer(text)):  # Greek numbers: 10 digits
        found.append("τηλέφωνο")
    if EMAIL.search(text):
        found.append("email")
    if ADDRESS.search(plain) or POSTCODE.search(plain):
        found.append("διεύθυνση")
    return found
