/* Everglade Web Studio - Client Onboarding Questionnaire
   - Sends answers to Formspree.
   - Saves a draft on this device so clients can come back later.
   - Saves a copy of submitted answers on this device (shared with the
     portal and Control Center on the same github.io address).
*/

(function () {
    "use strict";

    var form = document.getElementById("onboarding-form");
    if (!form) return;

    var DRAFT_KEY = "ewsOnboardingDraft";
    var SUBMISSIONS_KEY = "ewsOnboardingSubmissions";
    var THANK_YOU_URL = "https://juk3p.github.io/evergladewebstudio.io/thank-you.html?type=onboarding";
    var MAX_SAVED = 20;

    var fields = Array.prototype.slice.call(
        form.querySelectorAll("input, select, textarea")
    ).filter(function (field) {
        return field.name && field.type !== "hidden" && field.type !== "submit";
    });

    var progressText = document.getElementById("progress-text");
    var progressBar = document.getElementById("progress-bar");
    var progressFill = document.getElementById("progress-fill");
    var draftStatus = document.getElementById("draft-status");
    var clearDraftBtn = document.getElementById("clear-draft");
    var formError = document.getElementById("form-error");
    var submitButton = form.querySelector('button[type="submit"]');
    var sourceInput = document.getElementById("onboarding-source");
    var sourceDetailInput = document.getElementById("onboarding-source-detail");
    var subjectInput = document.getElementById("onboarding-subject");

    var saveTimer = null;
    var submitLock = 0;

    function readJSON(key, fallback) {
        try {
            var raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (error) {
            return fallback;
        }
    }

    function writeJSON(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (error) {
            return false;
        }
    }

    function fieldByName(name) {
        return form.elements.namedItem(name);
    }

    function fieldValue(name) {
        var field = fieldByName(name);
        return field ? String(field.value || "").trim() : "";
    }

    function formatWhen(value) {
        var date = value ? new Date(value) : null;
        if (!date || isNaN(date.getTime())) return "earlier";
        return date.toLocaleString("en-US", {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit"
        });
    }

    function formatClock(date) {
        return date.toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit"
        });
    }

    function fieldValues() {
        var values = {};
        fields.forEach(function (field) {
            values[field.name] = field.value;
        });
        return values;
    }

    function answeredCount() {
        return fields.filter(function (field) {
            return String(field.value || "").trim() !== "";
        }).length;
    }

    function updateProgress() {
        var count = answeredCount();
        var total = fields.length;
        var percent = total ? Math.round((count / total) * 100) : 0;

        if (progressText) {
            progressText.textContent = count + " of " + total + " questions answered";
        }
        if (progressBar) {
            progressBar.setAttribute("aria-valuenow", String(count));
            progressBar.setAttribute("aria-valuemax", String(total));
        }
        if (progressFill) {
            progressFill.style.width = percent + "%";
        }
    }

    function saveDraft(showStatus) {
        var hasContent = fields.some(function (field) {
            return String(field.value || "").trim() !== "";
        });

        if (!hasContent) {
            try { localStorage.removeItem(DRAFT_KEY); } catch (error) { /* ignore */ }
            if (draftStatus) draftStatus.textContent = "Answers save on this device as you type.";
            if (clearDraftBtn) clearDraftBtn.hidden = true;
            return;
        }

        var saved = writeJSON(DRAFT_KEY, {
            values: fieldValues(),
            savedAt: new Date().toISOString()
        });

        if (draftStatus && (showStatus || saved)) {
            draftStatus.textContent = saved
                ? "Draft saved on this device · " + formatClock(new Date())
                : "This browser blocked saved drafts. Your answers are still in the form.";
        }
        if (clearDraftBtn) clearDraftBtn.hidden = false;
    }

    function scheduleSave() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(function () { saveDraft(false); }, 350);
    }

    function restoreDraft() {
        var draft = readJSON(DRAFT_KEY, null);
        if (!draft || typeof draft !== "object" || !draft.values) return false;

        var restored = false;
        fields.forEach(function (field) {
            var value = draft.values[field.name];
            if (typeof value === "string" && value !== "") {
                field.value = value;
                restored = true;
            }
        });

        if (restored) {
            if (draftStatus) {
                draftStatus.textContent = "Draft restored from " + formatWhen(draft.savedAt) + ". You can keep writing.";
            }
            if (clearDraftBtn) clearDraftBtn.hidden = false;
        }
        return restored;
    }

    function clearDraft() {
        try { localStorage.removeItem(DRAFT_KEY); } catch (error) { /* ignore */ }
        form.reset();
        if (formError) {
            formError.hidden = true;
            formError.textContent = "";
        }
        updateProgress();
        updateSubject();
        if (draftStatus) draftStatus.textContent = "Draft cleared. Answers save on this device as you type.";
        if (clearDraftBtn) clearDraftBtn.hidden = true;
        if (fields[0]) fields[0].focus();
    }

    function resolveSource() {
        var params = new URLSearchParams(window.location.search);
        var source = (params.get("utm_source") || params.get("src") || "").trim();
        var medium = (params.get("utm_medium") || params.get("ref") || "").trim();

        if (!source) {
            var referrer = document.referrer || "";
            if (referrer.indexOf("portal.html") !== -1) {
                source = "portal";
            } else if (referrer.indexOf("control-center") !== -1) {
                source = "control_center";
            } else if (referrer.indexOf("evergladewebstudio.io") !== -1) {
                source = "website";
            } else if (referrer) {
                try {
                    source = new URL(referrer).hostname.replace(/^www\./, "");
                } catch (error) {
                    source = "referral";
                }
            } else {
                source = "direct";
            }
        }

        if (sourceInput) sourceInput.value = source.slice(0, 60);
        if (sourceDetailInput) sourceDetailInput.value = medium.slice(0, 60);
        return source;
    }

    function sourceLabel() {
        var source = sourceInput ? sourceInput.value : "direct";
        var medium = sourceDetailInput ? sourceDetailInput.value : "";
        return medium ? source + " (" + medium + ")" : source;
    }

    function updateSubject() {
        if (!subjectInput) return;
        var name = fieldValue("name");
        var business = fieldValue("business");
        var who = business || name || "New client";
        subjectInput.value = "New onboarding: " + who + " · " + sourceLabel();
    }

    function saveSubmission() {
        var record = {
            id: "onb-" + Date.now(),
            name: fieldValue("name"),
            email: fieldValue("email"),
            business: fieldValue("business"),
            submittedAt: new Date().toISOString(),
            source: sourceInput ? sourceInput.value : "direct",
            sourceDetail: sourceDetailInput ? sourceDetailInput.value : "",
            answers: {}
        };

        fields.forEach(function (field) {
            record.answers[field.name] = String(field.value || "").trim();
        });

        var list = readJSON(SUBMISSIONS_KEY, []);
        if (!Array.isArray(list)) list = [];
        list.unshift(record);
        writeJSON(SUBMISSIONS_KEY, list.slice(0, MAX_SAVED));
        return record;
    }

    /* Start */
    resolveSource();
    restoreDraft();
    updateProgress();
    updateSubject();

    fields.forEach(function (field) {
        field.addEventListener("input", function () {
            updateProgress();
            updateSubject();
            scheduleSave();
        });
        field.addEventListener("change", function () {
            updateProgress();
            updateSubject();
            saveDraft(false);
        });
    });

    if (clearDraftBtn) {
        clearDraftBtn.addEventListener("click", function () {
            if (window.confirm("Clear all answers and start over?")) {
                clearDraft();
            }
        });
    }

    form.addEventListener("submit", async function (event) {
        event.preventDefault();

        if (submitLock && Date.now() - submitLock < 1500) return;
        updateSubject();

        if (typeof form.reportValidity === "function" && !form.reportValidity()) {
            return;
        }

        submitLock = Date.now();
        if (formError) {
            formError.hidden = true;
            formError.textContent = "";
        }

        var originalText = submitButton ? submitButton.textContent : "";
        if (submitButton) {
            submitButton.disabled = true;
            submitButton.textContent = "Sending your answers…";
        }

        try {
            var response = await fetch(form.action, {
                method: "POST",
                body: new FormData(form),
                headers: { "Accept": "application/json" }
            });

            if (!response.ok) {
                throw new Error("Formspree returned " + response.status);
            }

            saveSubmission();
            try { localStorage.removeItem(DRAFT_KEY); } catch (error) { /* ignore */ }

            var source = sourceInput ? sourceInput.value : "direct";
            window.location.href = THANK_YOU_URL + "&utm_source=" + encodeURIComponent(source);
        } catch (error) {
            if (formError) {
                formError.textContent =
                    "Your answers are still here and saved on this device, but the form did not send. " +
                    "Check your internet connection and press Submit again. If it still fails, email julian.kepner@icloud.com.";
                formError.hidden = false;
                if (formError.scrollIntoView) {
                    formError.scrollIntoView({ behavior: "smooth", block: "center" });
                }
            }
            if (submitButton) {
                submitButton.disabled = false;
                submitButton.textContent = originalText;
            }
            submitLock = 0;
        }
    });
})();
