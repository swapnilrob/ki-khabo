// Escape user-supplied text (names, restaurant names, rejection reasons…)
// before putting it into email HTML — otherwise a name like
// "<a href=…>" is rendered as a link in someone else's inbox.
const escapeHtml = (value = "") =>
  String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

const wrapper = (content) => `
<div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background: #ffffff;">
  <div style="text-align: center; margin-bottom: 24px;">
    <span style="font-size: 28px; font-weight: 700; color: #E8913A;">🍴 Ki Khabo</span>
  </div>
  ${content}
  <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;" />
  <p style="font-size: 12px; color: #999; text-align: center;">
    This is an automated email from Ki Khabo. Do not reply to this email.
  </p>
</div>
`;

export const orderPlacedEmail = (userName, orderType, restaurantName, totalAmount) => ({
  subject: "Your " + orderType + " has been placed - Ki Khabo",
  html: wrapper(`
    <h2 style="color: #1A1A1A;">Hi ${escapeHtml(userName)},</h2>
    <p>Your <strong>${orderType}</strong> at <strong>${escapeHtml(restaurantName)}</strong> has been placed successfully.</p>
    ${totalAmount ? '<p style="font-size: 18px; font-weight: 700; color: #E8913A;">Total: ৳' + totalAmount + "</p>" : ""}
    <p>The restaurant will review your ${orderType} shortly. You'll be notified when they respond.</p>
  `),
});

export const orderStatusEmail = (userName, orderType, restaurantName, status, reason) => ({
  subject: "Your " + orderType + " has been " + status + " - Ki Khabo",
  html: wrapper(`
    <h2 style="color: #1A1A1A;">Hi ${escapeHtml(userName)},</h2>
    <p>Your <strong>${orderType}</strong> at <strong>${escapeHtml(restaurantName)}</strong> has been
    <strong style="color: ${status === "approved" || status === "completed" ? "#1E7D34" : status === "rejected" ? "#C0392B" : "#2563eb"};">
      ${status}
    </strong>.</p>
    ${reason ? '<p style="color: #666;">Reason: ' + escapeHtml(reason) + "</p>" : ""}
  `),
});

export const newOrderForOwnerEmail = (ownerName, orderType, userName, totalAmount) => ({
  subject: "New " + orderType + " received - Ki Khabo",
  html: wrapper(`
    <h2 style="color: #1A1A1A;">Hi ${escapeHtml(ownerName)},</h2>
    <p>You have a new <strong>${orderType}</strong> from <strong>${escapeHtml(userName)}</strong>.</p>
    ${totalAmount ? '<p style="font-size: 18px; font-weight: 700; color: #E8913A;">Total: ৳' + totalAmount + "</p>" : ""}
    <p>Please review it in your owner dashboard.</p>
  `),
});

export const applicationReceivedEmail = (ownerName, businessName) => ({
  subject: "Application received - Ki Khabo",
  html: wrapper(`
    <h2 style="color: #1A1A1A;">Hi ${escapeHtml(ownerName)},</h2>
    <p>Your restaurant <strong>${escapeHtml(businessName)}</strong> has been submitted for verification.</p>
    <p>An admin will review your application shortly. You'll receive another email when a decision is made.</p>
  `),
});

export const applicationDecisionEmail = (ownerName, businessName, status, reason) => ({
  subject: "Restaurant " + status + " - Ki Khabo",
  html: wrapper(`
    <h2 style="color: #1A1A1A;">Hi ${escapeHtml(ownerName)},</h2>
    <p>Your restaurant <strong>${escapeHtml(businessName)}</strong> has been
    <strong style="color: ${status === "approved" ? "#1E7D34" : "#C0392B"};">${status}</strong>.</p>
    ${status === "approved" ? "<p>Your restaurant is now live and visible to users. You can start adding menu items.</p>" : ""}
    ${reason ? '<p style="color: #666;">Reason: ' + escapeHtml(reason) + "</p>" : ""}
  `),
});

export const subscriptionEmail = (userName, action, planName) => ({
  subject: "Subscription " + action + " - Ki Khabo",
  html: wrapper(`
    <h2 style="color: #1A1A1A;">Hi ${escapeHtml(userName)},</h2>
    <p>Your <strong>${escapeHtml(planName || "Premium")}</strong> subscription has been
    <strong style="color: ${action === "activated" ? "#1E7D34" : "#C0392B"};">${action}</strong>.</p>
    ${action === "activated" ? "<p>You now have access to the AI Nutrition Assistant, AI Food Image Recognition, and loyalty discounts.</p>" : "<p>Your premium features have been deactivated. You can resubscribe anytime.</p>"}
  `),
});


export const mealPlanReminderEmail = (userName, dayName, planName, meals = [], totals = {}) => ({
  subject: "Today's meal plan (" + dayName + ") - Ki Khabo",
  html: wrapper(`
    <h2 style="color: #1A1A1A;">Good morning, ${escapeHtml(userName)}!</h2>
    <p>Here are your planned meals for <strong>${escapeHtml(dayName)}</strong> from
    <strong>${escapeHtml(planName)}</strong>:</p>
    <div style="background: #FDF3E7; border-radius: 8px; padding: 16px; margin: 12px 0;">
      ${
        meals.length > 0
          ? meals
              .map(
                (m) =>
                  '<p style="margin: 6px 0;">🍽️ <strong style="text-transform: capitalize;">' +
                  escapeHtml(m.slot) + ":</strong> " + escapeHtml(m.name) +
                  (m.restaurant ? ' <span style="color: #5F6368;">· ' + escapeHtml(m.restaurant) + "</span>" : "") +
                  ' <span style="color: #9CA3AF;">(' + m.calories + " kcal · ৳" + m.price + ")</span></p>"
              )
              .join("")
          : '<p style="color: #9CA3AF;">No meals planned for today.</p>'
      }
    </div>
    ${
      meals.length > 0
        ? '<p style="font-weight: 600;">Total: ' + (totals.calories || 0) + " kcal · ৳" + (totals.cost || 0) + "</p>"
        : ""
    }
    <p>Have a healthy day!</p>
    <p style="font-size: 12px; color: #9CA3AF;">You can turn these reminders off in the Meal Planner.</p>
  `),
});

export const passwordResetEmail = (userName, link, minutes) => ({
  subject: "Reset your Ki Khabo password",
  html: wrapper(`
    <h2 style="color: #1A1A1A;">Hi ${escapeHtml(userName)},</h2>
    <p>Someone (hopefully you) asked to reset the password for your Ki Khabo account.</p>
    <p style="text-align: center; margin: 28px 0;">
      <a href="${escapeHtml(link)}" style="background: #E8913A; color: #ffffff; padding: 12px 28px; border-radius: 999px; text-decoration: none; font-weight: 600;">Choose a new password</a>
    </p>
    <p style="color: #666; font-size: 13px;">The link works once and expires in ${minutes} minutes. If you didn't ask for this, ignore this email — your password stays the same.</p>
  `),
});
