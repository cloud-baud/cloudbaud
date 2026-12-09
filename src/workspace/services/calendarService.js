import {
    listSpokeEntities,
    saveSpokeEntity,
    updateSpokeEntity,
    archiveSpokeEntity,
} from '@/shared/lib/spokeEntitiesClient';

export const CalendarService = {
    // READ: Get events within a date range (from saas.entities, entity_type = 'calendar_event')
    getEvents: async (startDate, endDate) => {
        const items = await listSpokeEntities('calendar_event', { limit: 500 });
        const startMs = startDate ? new Date(startDate).getTime() : -Infinity;
        const endMs = endDate ? new Date(endDate).getTime() : Infinity;
        return items.filter((ev) => {
            const evStart = ev.start_time ? new Date(ev.start_time).getTime() : 0;
            const evEnd = ev.end_time ? new Date(ev.end_time).getTime() : evStart;
            return evStart <= endMs && evEnd >= startMs;
        });
    },

    // CREATE: Add a new event
    createEvent: async (event) => {
        return saveSpokeEntity('calendar_event', event, {
            name: event?.title || 'Calendar Event',
        });
    },

    // UPDATE: Update an existing event
    updateEvent: async (id, updates) => {
        return updateSpokeEntity(id, 'calendar_event', updates);
    },

    // ARCHIVE: Soft-archive an event (additive-only: never hard DELETE)
    deleteEvent: async (id) => {
        await archiveSpokeEntity(id, 'calendar_event');
        return true;
    },
};

export const BookingService = {
    // READ: Get public availability rules (from saas.entities, entity_type = 'booking_availability')
    getAvailability: async () => {
        return listSpokeEntities('booking_availability', { publicRead: true, limit: 100 });
    },

    // READ: Get busy slots (sanitized public slots from saas.entities)
    getBusyTimes: async (date) => {
        const startOfDay = new Date(date);
        startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = new Date(date);
        endOfDay.setHours(23, 59, 59, 999);

        const slots = await listSpokeEntities('calendar_busy_slot', { publicRead: true, limit: 500 });
        return slots
            .filter((s) => {
                if (!s.start_time || !s.end_time) return false;
                const sStart = new Date(s.start_time).getTime();
                const sEnd = new Date(s.end_time).getTime();
                return sEnd >= startOfDay.getTime() && sStart <= endOfDay.getTime();
            })
            .map((s) => ({ start_time: s.start_time, end_time: s.end_time }));
    },

    // CREATE: Public booking submission
    createBooking: async (bookingDetails) => {
        const { name, email, notes, startTime, endTime } = bookingDetails;
        const payload = {
            title: `Meeting: ${name}`,
            description: `Booked via Portal.\nEmail: ${email}\nNotes: ${notes}`,
            start_time: startTime,
            end_time: endTime,
            category: 'Meeting',
            user_email: email,
        };
        return saveSpokeEntity('calendar_event', payload, {
            name: payload.title,
            publicSubmission: true,
        });
    },
};
