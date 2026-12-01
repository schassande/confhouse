import { setGlobalOptions } from 'firebase-functions';
import { createPerson } from './person/create';
import { importConferenceHall } from './integrations/conference-hall/import';
import { resetConferenceHallImport } from './integrations/conference-hall/reset-import';
import { deleteConference } from './conference/lifecycle/delete';
import { duplicateConference } from './conference/lifecycle/duplicate';
import { refreshConferenceDashboard } from './conference/dashboard/refresh';
import { refreshVoxxrinSchedule } from './integrations/voxxrin/refresh-schedule';
import { refreshVoxxrinOccupation } from './integrations/voxxrin/refresh-occupation';
import { fetchBilletweb } from './ticket/billetweb/fetch';
import { recomputeConferenceDashboardDaily } from './scheduler/conference/recompute-dashboard-daily';
import { speakerSessionAction } from './conference/speakers/session-action';
import { allocateSponsorTickets } from './ticket/sponsor/allocate';
import { deleteSponsorParticipantTicket } from './ticket/sponsor/delete';
import { listSponsorParticipantTickets } from './ticket/sponsor/list';
import { sendSponsorParticipantTicket } from './ticket/sponsor/send';
import { upsertSponsorParticipantTicket } from './ticket/sponsor/upsert';
import { assignSponsorBooth } from './sponsor/status/assign-booth';
import { updateSponsorPaymentStatus } from './sponsor/status/update-payment-status';
import { updateSponsorStatus } from './sponsor/status/update-status';
import { downloadSponsorInvoice } from './sponsor/documents/download-invoice';
import { downloadSponsorPaidInvoice } from './sponsor/documents/download-paid-invoice';
import { downloadSponsorOrderForm } from './sponsor/documents/download-order-form';
import { sendSponsorAdministrativeSummary } from './sponsor/communication/send-administrative-summary';
import { sendSponsorApplicationConfirmation } from './sponsor/communication/send-application-confirmation';
import { sendSponsorInvoice } from './sponsor/communication/send-invoice';
import { sendSponsorPaidInvoice } from './sponsor/communication/send-paid-invoice';
import { sendSponsorOrderForm } from './sponsor/communication/send-order-form';
import { sendSponsorPaymentReminder } from './sponsor/communication/send-payment-reminder';
import { sendSponsorTicketOpened, sendSponsorTicketReminder } from './sponsor/common';
import { notifyManagerOnSponsorCreate } from './sponsor/communication/notify-manager-on-sponsor-create';
import { listPublicSponsors } from './sponsor/public-list';
import { deleteSpeakerTicket } from './ticket/speaker/delete';
import { upsertSpeakerTicket } from './ticket/speaker/upsert';
import { syncSpeakerTicket, synchronizeSpeakerTickets } from './ticket/speaker/sync';
import { managePersonAccount } from './person/account-admin';

setGlobalOptions({ maxInstances: 10 });

export {
  createPerson,
  importConferenceHall,
  resetConferenceHallImport,
  deleteConference,
  duplicateConference,
  refreshConferenceDashboard,
  refreshVoxxrinSchedule,
  refreshVoxxrinOccupation,
  fetchBilletweb,
  speakerSessionAction,
  updateSponsorStatus,
  updateSponsorPaymentStatus,
  assignSponsorBooth,
  allocateSponsorTickets,
  listSponsorParticipantTickets,
  upsertSponsorParticipantTicket,
  deleteSponsorParticipantTicket,
  sendSponsorParticipantTicket,
  downloadSponsorOrderForm,
  downloadSponsorInvoice,
  downloadSponsorPaidInvoice,
  sendSponsorOrderForm,
  sendSponsorInvoice,
  sendSponsorPaidInvoice,
  sendSponsorPaymentReminder,
  sendSponsorTicketOpened,
  sendSponsorTicketReminder,
  sendSponsorApplicationConfirmation,
  sendSponsorAdministrativeSummary,
  notifyManagerOnSponsorCreate,
  listPublicSponsors,
  recomputeConferenceDashboardDaily,
  upsertSpeakerTicket,
  synchronizeSpeakerTickets,
  syncSpeakerTicket,
  deleteSpeakerTicket,
  managePersonAccount,
};
