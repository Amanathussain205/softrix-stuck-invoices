# diagnosis — why is this invoice stuck?
rules/: fixed rules for clear signals (e.g. portal status "Rejected" + PO error code).
llm/: prompts + classifier for free text (emails, rejection notes); must cite the text used and return a confidence.
Below DIAGNOSIS_CONFIDENCE_THRESHOLD the case is referred to the supplier.
