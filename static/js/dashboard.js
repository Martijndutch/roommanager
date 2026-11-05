// ========================================
// TIMEZONE HELPER FUNCTIONS
// ========================================
// These functions help us display times correctly in Amsterdam timezone
// Why? Because JavaScript dates can be confusing with timezones!
// We create these formatters ONCE at the start (not every time we need them)
// This makes the code 100x faster than the old method

// Create a formatter for displaying time like "14:30"
const timeFormatterAmsterdam = new Intl.DateTimeFormat('nl-NL', {
    timeZone: 'Europe/Amsterdam',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false  // Use 24-hour format (14:00 instead of 2:00 PM)
});

// Create a formatter for just the hour (like "14")
const hourFormatterAmsterdam = new Intl.DateTimeFormat('nl-NL', {
    timeZone: 'Europe/Amsterdam',
    hour: 'numeric',
    hour12: false
});

// Create a formatter for just the minutes (like "30")
const minuteFormatterAmsterdam = new Intl.DateTimeFormat('nl-NL', {
    timeZone: 'Europe/Amsterdam',
    minute: 'numeric',
    hour12: false
});

/**
 * Get the hour and minute from a date string in Amsterdam timezone
 * @param {string} isoString - Date string like "2025-11-24T14:30:00"
 * @returns {object} - Object with hour and minute as numbers, e.g., {hour: 14, minute: 30}
 */
function getAmsterdamTime(isoString) {
    const date = new Date(isoString);  // Convert string to Date object
    const parts = timeFormatterAmsterdam.formatToParts(date);  // Break down into hour/minute
    const hour = Number(parts.find(p => p.type === 'hour').value);  // Get hour as number
    const minute = Number(parts.find(p => p.type === 'minute').value);  // Get minute as number
    return { hour, minute };
}

/**
 * Format a date string to show time in Amsterdam timezone
 * @param {string} isoString - Date string like "2025-11-24T14:30:00"
 * @returns {string} - Formatted time like "14:30"
 */
function formatTimeAmsterdam(isoString) {
    return timeFormatterAmsterdam.format(new Date(isoString));
}

// ========================================
// ZOOM/DISPLAY MODE CONTROL
// ========================================
// This allows the dashboard to be displayed in "compact" mode for smaller screens

/**
 * Set the zoom/display mode of the dashboard
 * @param {string} mode - Either 'compact' or 'normal'
 * Compact mode makes everything smaller to fit more on screen
 */
function setZoom(mode) {
    if (mode === 'compact') {
        document.body.classList.add('compact-mode');  // Add CSS class for compact styling
    } else {
        document.body.classList.remove('compact-mode');  // Remove it for normal mode
    }
}

// ========================================
// URL PARAMETER HANDLING
// ========================================
// Check if the URL has special parameters like ?zoom=compact or ?room=xxx@svarc.nl
// This allows the dashboard to be customized when opened

const urlParams = new URLSearchParams(window.location.search);  // Parse URL parameters
const urlZoom = urlParams.get('zoom');  // Get the 'zoom' parameter (if exists)
const filterRoomEmail = urlParams.get('room');  // Get the 'room' parameter to filter by specific room

// If URL says ?zoom=compact or ?zoom=75, switch to compact mode
if (urlZoom === 'compact' || urlZoom === '75') {
    setZoom('compact');
}

// ========================================
// CLOCK DISPLAY
// ========================================
// Show current time in the header and update it every second

/**
 * Update the clock display in the header
 * This runs every second to keep the time accurate
 */
function updateClock() {
    const now = new Date();  // Get current time
    // Update the clock element with formatted time
    document.getElementById('clock').textContent = now.toLocaleTimeString('nl-NL', { 
        hour: '2-digit', 
        minute: '2-digit',
        second: '2-digit'
    });
}

setInterval(updateClock, 1000);  // Run updateClock every 1000ms (1 second)
updateClock();  // Run it once immediately so we don't wait 1 second

// ========================================
// GLOBAL VARIABLES
// ========================================
// These store data that multiple functions need to access

let currentBookingData = null;  // Stores info about the meeting being booked (room, date)
let allMeetingsData = [];  // Array of all meetings loaded from the server
let allRoomsData = [];  // Array of all available rooms
let workingHoursData = {};  // Object storing when each room is open (e.g., {room@email: {hours}})

// ========================================
// HTML ENTITY DECODER
// ========================================
// Converts HTML codes like &amp; back to & so they display correctly

/**
 * Decode HTML entities in a string
 * @param {string} html - String that might contain HTML entities like &amp; or &lt;
 * @returns {string} - Decoded string with actual characters like & or <
 * Example: "&amp;" becomes "&"
 */
function decodeHtml(html) {
    const txt = document.createElement('textarea');  // Create a temporary textarea element
    txt.innerHTML = html;  // Put the HTML string in it (browser decodes it automatically)
    return txt.value;  // Get the decoded text back
}

// ========================================
// BOOKING MODAL FUNCTIONS
// ========================================
// These functions handle opening and managing the booking form

/**
 * Open the booking modal (popup form) to book a meeting
 * @param {string} room - Name of the room to book
 * @param {Date} date - Date for the meeting
 */
function openBookingModal(room, date) {
    // Check if user is logged in
    if (!isLoggedIn) {
        // Save what they wanted to do so we can continue after login
        sessionStorage.setItem('pendingBooking', JSON.stringify({ room, date: date.toISOString() }));
        // Redirect to login page
        window.location.href = '/arcrooms/login?redirect=booking';
        return;  // Stop here, they need to login first
    }
    
    // Decode HTML entities in room name (e.g., &amp; -> &)
    // This fixes issues with room names like "Bestuur &amp; Commissiekamer"
    room = decodeHtml(room);
    
    // Store the booking info globally so other functions can access it
    currentBookingData = { room, date };
    
    // ========================================
    // POPULATE ROOM DROPDOWN
    // ========================================
    // Fill the dropdown with all available rooms
    const roomSelect = document.getElementById('modalRoom');  // Get the dropdown element
    roomSelect.innerHTML = '<option value="">-- Selecteer ruimte --</option>';  // Start with empty option
    
    // Loop through all rooms and add them to dropdown
    allRoomsData.forEach(r => {
        const option = document.createElement('option');  // Create a new <option> element
        option.value = r.displayName;  // Set the value (what gets sent to server)
        option.textContent = r.displayName;  // Set the text (what user sees)
        if (r.displayName === room) {
            option.selected = true;  // Pre-select this room if it matches
        }
        roomSelect.appendChild(option);  // Add the option to the dropdown

    });
    
    // ========================================
    // POPULATE DATE DROPDOWN
    // ========================================
    // Fill the dropdown with the next 14 days so users can pick a date
    const dateSelect = document.getElementById('modalDate');  // Get the dropdown element
    dateSelect.innerHTML = '<option value="">-- Selecteer datum --</option>';  // Start with empty option
    const today = new Date();  // Get today's date
    today.setHours(0, 0, 0, 0);  // Set to midnight (ignore time part)
    
    // Loop through next 14 days
    for (let i = 0; i < 14; i++) {
        const d = new Date(today);  // Copy today's date
        d.setDate(today.getDate() + i);  // Add 'i' days to it
        const option = document.createElement('option');  // Create option element
        
        // IMPORTANT: Build date string manually to avoid timezone problems!
        // If we use .toISOString() it converts to UTC which can change the date
        // Example: December 4 at 1:00 AM becomes December 3 at 11:00 PM UTC
        const year = d.getFullYear();  // Get year like 2025
        const month = String(d.getMonth() + 1).padStart(2, '0');  // Get month like "12" (add 1 because JavaScript months start at 0!)
        const day = String(d.getDate()).padStart(2, '0');  // Get day like "04"
        const dateStr = `${year}-${month}-${day}`;  // Combine into "2025-12-04"
        
        option.value = dateStr;  // Set the value (what gets sent to server)
        // Set the text (what user sees) like "maandag 4 december 2025"
        option.textContent = d.toLocaleDateString('nl-NL', { 
            weekday: 'long',  // Show full day name
            year: 'numeric',  // Show full year
            month: 'long',  // Show full month name
            day: 'numeric'  // Show day number
        });
        
        // Check if this date matches the one we're booking for, and pre-select it
        const passedDateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        if (dateStr === passedDateStr) {
            option.selected = true;  // Mark this option as selected
        }
        dateSelect.appendChild(option);  // Add option to dropdown
    }
    
    // ========================================
    // DYNAMIC TIME SLOT UPDATE FUNCTION
    // ========================================
    // This function runs whenever user changes room or date
    // It recalculates which time slots are available
    const updateTimeSlots = () => {
        const selectedRoom = roomSelect.value;  // Get currently selected room
        const selectedDateStr = dateSelect.value;  // Get currently selected date
        
        // Only proceed if both room and date are selected
        if (selectedRoom && selectedDateStr) {
            // Update the global booking data with new selections
            currentBookingData.room = selectedRoom;
            currentBookingData.date = new Date(selectedDateStr + 'T12:00:00');  // Create date object (time doesn't matter here)
            
            // Find all meetings for this room on this date
            const roomMeetings = allMeetingsData.filter(m => 
                m.room === selectedRoom &&  // Same room
                getDateKey(m.start) === selectedDateStr  // Same date
            );
            
            // Regenerate the time slot dropdowns based on these meetings
            populateTimeSlots(roomMeetings);
        }
    };
    
    // Attach the update function to room and date dropdowns
    // This means it runs automatically whenever user changes either dropdown
    roomSelect.onchange = updateTimeSlots;
    dateSelect.onchange = updateTimeSlots;
    
    // ========================================
    // INITIAL TIME SLOT POPULATION
    // ========================================
    // Do the initial setup of time slots based on what was clicked
    const dateKey = date.toISOString().split('T')[0];  // Get date in YYYY-MM-DD format
    const roomMeetings = allMeetingsData.filter(m => 
        m.room === room &&  // Filter to this room
        getDateKey(m.start) === dateKey  // Filter to this date
    );
    
    // Fill in the time slots for start and end time
    populateTimeSlots(roomMeetings);
    
    // ========================================
    // SHOW THE MODAL
    // ========================================
    document.getElementById('bookingModal').classList.add('show');  // Make the popup visible
    document.getElementById('successMessage').style.display = 'none';  // Hide success message (in case it was shown before)
    document.getElementById('errorMessage').style.display = 'none';  // Hide error message (in case it was shown before)
}

// ========================================
// AUTO-OPEN MODAL AFTER LOGIN
// ========================================
// If user just logged in and was trying to book, automatically open the booking form
if (isLoggedIn && (loginRedirect || sessionStorage.getItem('pendingBooking'))) {
    const pending = sessionStorage.getItem('pendingBooking');  // Get saved booking data
    if (pending) {
        try {
            const { room, date } = JSON.parse(pending);  // Parse the saved data
            sessionStorage.removeItem('pendingBooking');  // Clear it so it doesn't run again
            // Wait a bit for the page to fully load data from server
            setTimeout(() => {
                openBookingModal(room, new Date(date));  // Open the modal with saved room and date
            }, 1000);  // Wait 1 second
        } catch (e) {
            console.error('Failed to restore pending booking:', e);  // Log error if something went wrong
        }
    } else if (loginRedirect) {
        // User just logged in by clicking QR code - open booking modal with first room and today
        setTimeout(async () => {
            // Wait until rooms data has loaded from server
            while (allRoomsData.length === 0) {
                await new Promise(resolve => setTimeout(resolve, 100));  // Check every 100ms
            }
            // Now we have rooms, open modal with first room
            if (allRoomsData.length > 0) {
                const firstRoom = allRoomsData[0].displayName;  // Get first room name
                openBookingModal(firstRoom, new Date());  // Open modal for today
            }
        }, 500);  // Start checking after 500ms
    }
    // Tell server to clear the redirect flag (so page refresh doesn't open modal again)
    fetch('/arcrooms/api/clear-redirect', { method: 'POST' });
}

// ========================================
// POPULATE TIME SLOTS FUNCTION
// ========================================
// This fills the start time and end time dropdowns with available times
// It's smart: it only shows times when the room is open and not already booked

/**
 * Generate time slot options based on room availability and existing meetings
 * @param {Array} existingMeetings - Array of meetings already booked for this room/date
 */
function populateTimeSlots(existingMeetings) {
    const startSelect = document.getElementById('startTime');  // Get start time dropdown
    const endSelect = document.getElementById('endTime');  // Get end time dropdown
    
    // Clear existing options
    startSelect.innerHTML = '<option value="">-- Selecteer starttijd --</option>';
    endSelect.innerHTML = '<option value="">-- Selecteer eindtijd --</option>';
    
    // ========================================
    // GET ROOM WORKING HOURS
    // ========================================
    // Find out when this room is open (e.g., Monday 9:00-17:00)
    const room = currentBookingData.room;  // Which room we're booking
    const roomData = allRoomsData.find(r => r.displayName === room);  // Find room details
    const workingHours = roomData ? workingHoursData[roomData.emailAddress] : null;  // Get its hours
    const date = currentBookingData.date;  // Which date we're booking
    // Get day of week as string (e.g., 'monday', 'tuesday')
    const dayOfWeek = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][date.getDay()];
    
    // ========================================
    // GENERATE ALL POSSIBLE TIME SLOTS
    // ========================================
    // Create 30-minute intervals from 7:00 to 22:00
    const slots = [];
    for (let hour = 7; hour <= 22; hour++) {
        for (let minute of [0, 30]) {  // 0 and 30 minutes past the hour
            if (hour === 22 && minute === 30) break;  // Stop at 22:00 (don't add 22:30)
            const time = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;  // Format like "09:00"
            slots.push(time);
        }
    }
    
    // ========================================
    // FILTER TO ONLY AVAILABLE SLOTS
    // ========================================
    // Remove times when room is closed or already booked
    const availableSlots = slots.filter(slot => {
        const slotTime = new Date(`2000-01-01T${slot}:00`);  // Create date object for time comparison
        
        // CHECK 1: Is room open at this time?
        if (workingHours && workingHours.timeSlots && workingHours.timeSlots.length > 0) {
            // Get working hours for this day of week
            const daySlots = workingHours.timeSlots.filter(ts => ts.daysOfWeek && ts.daysOfWeek.includes(dayOfWeek));
            
            if (daySlots.length === 0) {
                return false;  // Room is closed on this day
            }
            
            // Check if our time slot falls within any of the working hour blocks
            const inWorkingHours = daySlots.some(ts => {
                const [startH, startM] = ts.startTime.split(':').map(Number);  // Parse "09:00" to hour=9, minute=0
                const [endH, endM] = ts.endTime.split(':').map(Number);  // Parse "17:00" to hour=17, minute=0
                const startMinutes = startH * 60 + startM;  // Convert to minutes since midnight
                const endMinutes = endH * 60 + endM;
                const slotMinutes = slotTime.getHours() * 60 + slotTime.getMinutes();  // Convert slot to minutes
                return slotMinutes >= startMinutes && slotMinutes < endMinutes;  // Is slot within this block?
            });
            
            if (!inWorkingHours) {
                return false;  // Room is closed at this time, skip this slot
            }
        }
        
        // CHECK 2: Is there already a meeting at this time?
        for (let meeting of existingMeetings) {
            // Meeting times come from server in UTC, convert to Amsterdam time
            const { hour: meetingStartHours, minute: meetingStartMinutes } = getAmsterdamTime(meeting.start);
            const { hour: meetingEndHours, minute: meetingEndMinutes } = getAmsterdamTime(meeting.end);
            
            // Create time objects for comparison (we only care about time, not date)
            const meetingStartTime = new Date(`2000-01-01T${meetingStartHours.toString().padStart(2, '0')}:${meetingStartMinutes.toString().padStart(2, '0')}:00`);
            const meetingEndTime = new Date(`2000-01-01T${meetingEndHours.toString().padStart(2, '0')}:${meetingEndMinutes.toString().padStart(2, '0')}:00`);
            
            // Check if our slot overlaps with this meeting
            // A slot is busy if it starts during a meeting (slot >= meeting start AND slot < meeting end)
            if (slotTime >= meetingStartTime && slotTime < meetingEndTime) {
                console.log(`Slot ${slot} blocked by meeting: ${meeting.subject} (${meetingStartHours}:${meetingStartMinutes.toString().padStart(2, '0')} - ${meetingEndHours}:${meetingEndMinutes.toString().padStart(2, '0')})`);
                return false;  // Slot is occupied
            }
        }
        return true;  // Slot is available!
    });
    
    console.log('Available start time slots:', availableSlots);
    
    // ========================================
    // ADD AVAILABLE TIMES TO START TIME DROPDOWN
    // ========================================
    availableSlots.forEach(slot => {
        const option = document.createElement('option');
        option.value = slot;  // e.g., "14:00"
        option.textContent = slot;  // Display "14:00"
        startSelect.appendChild(option);  // Add to dropdown
    });
}

// ========================================
// SETUP END TIME HANDLER
// ========================================
// This function sets up the "smart" behavior for the end time dropdown
// When user selects a start time, it automatically updates end time options
// to only show valid times (after start, before room closes, not overlapping meetings)

/**
 * Setup the event handler for the start time dropdown
 * This runs once when page loads to attach the event listener
 */
function setupEndTimeHandler() {
    const startSelect = document.getElementById('startTime');  // Get start time dropdown
    const endSelect = document.getElementById('endTime');  // Get end time dropdown
    
    // Attach event listener that runs whenever start time changes
    startSelect.addEventListener('change', function updateEndTimes() {
        const startTime = this.value;  // Get selected start time like "14:00"
        if (!startTime) {
            // No start time selected, clear end time options
            endSelect.innerHTML = '<option value="">-- Selecteer eindtijd --</option>';
            return;
        }
        
        // Clear existing end time options
        endSelect.innerHTML = '<option value="">-- Selecteer eindtijd --</option>';
        
        // Make sure we have booking data to work with
        if (!currentBookingData) return;
        
        // ========================================
        // GET CONTEXT FOR END TIME CALCULATION
        // ========================================
        const room = currentBookingData.room;  // Which room we're booking
        const roomData = allRoomsData.find(r => r.displayName === room);  // Find room details
        const workingHours = roomData ? workingHoursData[roomData.emailAddress] : null;  // Get room hours
        const date = currentBookingData.date;  // Which date we're booking
        const dayOfWeek = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][date.getDay()];
        
        // Get all existing meetings for this room on this date
        const dateKey = date.toISOString().split('T')[0];
        const existingMeetings = allMeetingsData.filter(m => 
            m.room === room &&  // Same room
            getDateKey(m.start) === dateKey  // Same date
        );
        
        // ========================================
        // GENERATE ALL POSSIBLE TIME SLOTS AGAIN
        // ========================================
        const slots = [];
        for (let hour = 7; hour <= 22; hour++) {
            for (let minute of [0, 30]) {
                if (hour === 22 && minute === 30) break;
                const time = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;
                slots.push(time);
            }
        }
        
        // Find where our start time is in the slots array
        const startIndex = slots.indexOf(startTime);
        const startTimeDate = new Date(`2000-01-01T${startTime}:00`);
        const startMinutes = startTimeDate.getHours() * 60 + startTimeDate.getMinutes();  // Convert to minutes
        
        // ========================================
        // FIND WHEN ROOM CLOSES (WORKING HOURS END)
        // ========================================
        let workingHoursEndMinutes = 22 * 60;  // Default to 22:00
        if (workingHours && workingHours.timeSlots && workingHours.timeSlots.length > 0) {
            // Find which working hours block contains our start time
            const daySlots = workingHours.timeSlots.filter(ts => ts.daysOfWeek && ts.daysOfWeek.includes(dayOfWeek));
            
            for (const ts of daySlots) {
                const [startH, startM] = ts.startTime.split(':').map(Number);
                const [endH, endM] = ts.endTime.split(':').map(Number);
                const blockStartMinutes = startH * 60 + startM;
                const blockEndMinutes = endH * 60 + endM;
                
                // Is our start time within this block?
                if (startMinutes >= blockStartMinutes && startMinutes < blockEndMinutes) {
                    workingHoursEndMinutes = blockEndMinutes;  // Use this block's end time
                    break;
                }
            }
        }
        
        // ========================================
        // FIND VALID END TIMES
        // ========================================
        // End time must be: after start, before room closes, not overlapping meetings
        for (let i = startIndex + 1; i < slots.length; i++) {  // Start AFTER the start time
            const endSlot = slots[i];  // e.g., "15:00"
            const endTime = new Date(`2000-01-01T${endSlot}:00`);
            const endMinutes = endTime.getHours() * 60 + endTime.getMinutes();
            
            // Stop if we've reached when the room closes
            if (endMinutes > workingHoursEndMinutes) {
                break;  // Can't book past closing time
            }
            
            // Check if the time range from start to this end time is free
            let rangeAvailable = true;  // Assume it's free unless we find a conflict
            for (let meeting of existingMeetings) {
                // Get meeting times in Amsterdam timezone
                const { hour: meetingStartHours, minute: meetingStartMinutes } = getAmsterdamTime(meeting.start);
                const { hour: meetingEndHours, minute: meetingEndMinutes } = getAmsterdamTime(meeting.end);
                
                const meetingStartTime = new Date(`2000-01-01T${meetingStartHours.toString().padStart(2, '0')}:${meetingStartMinutes.toString().padStart(2, '0')}:00`);
                const meetingEndTime = new Date(`2000-01-01T${meetingEndHours.toString().padStart(2, '0')}:${meetingEndMinutes.toString().padStart(2, '0')}:00`);
                
                // Check if our proposed booking overlaps with this meeting
                // Meetings DON'T overlap if: our end <= meeting start OR our start >= meeting end
                // So they DO overlap if: NOT (our end <= meeting start OR our start >= meeting end)
                if (!(endTime <= meetingStartTime || startTimeDate >= meetingEndTime)) {
                    rangeAvailable = false;  // There's a conflict!
                    break;  // No need to check other meetings
                }
            }
            
            // If this end time is valid, add it to dropdown
            if (rangeAvailable) {
                const option = document.createElement('option');
                option.value = endSlot;  // e.g., "16:00"
                option.textContent = endSlot;  // Display "16:00"
                endSelect.appendChild(option);  // Add to dropdown
            } else {
                break;  // If we hit a conflict, stop checking (all later times will also conflict)
            }
        }
    });
}

// Run the setup function once when page loads
setupEndTimeHandler();

// ========================================
// CLOSE MODAL FUNCTION
// ========================================
// Hides the booking popup and clears the form

/**
 * Close the booking modal and reset the form
 */
function closeModal() {
    document.getElementById('bookingModal').classList.remove('show');  // Hide the popup
    document.getElementById('bookingForm').reset();  // Clear all form fields
}

// ========================================
// FORM SUBMISSION HANDLER
// ========================================
// This runs when user clicks "Book Meeting" button
// It sends the booking data to the server

document.getElementById('bookingForm').addEventListener('submit', async function(e) {
    e.preventDefault();  // Stop form from doing a normal page refresh
    
    // IMPORTANT: Read values directly from dropdowns to avoid HTML encoding issues
    // Don't use currentBookingData.room which might still have &amp; instead of &
    const selectedRoom = document.getElementById('modalRoom').value;
    const selectedDate = document.getElementById('modalDate').value;
    
    // Collect all form data into an object
    const formData = {
        room: selectedRoom,  // Room name (e.g., "Bestuur & Commissiekamer")
        date: selectedDate,  // Date like "2025-12-04"
        startTime: document.getElementById('startTime').value,  // Time like "14:00"
        endTime: document.getElementById('endTime').value,  // Time like "16:00"
        subject: document.getElementById('subject').value,  // Meeting title
        notes: document.getElementById('notes').value  // Optional notes
    };

    try {
        // Send booking request to server
        const response = await fetch('/arcrooms/api/request-meeting', {
            method: 'POST',  // POST because we're creating something
            headers: {
                'Content-Type': 'application/json'  // Tell server we're sending JSON
            },
            body: JSON.stringify(formData)  // Convert formData object to JSON string
        });

        const result = await response.json();  // Parse server response

        if (response.ok) {
            // SUCCESS! Show success message
            document.getElementById('successMessage').textContent = 'Vergadering succesvol geboekt!';
            document.getElementById('successMessage').style.display = 'block';
            document.getElementById('bookingForm').reset();  // Clear form
            // Wait 2 seconds, then close modal and refresh meetings
            setTimeout(() => {
                closeModal();
                loadMeetings();  // Reload meetings to show the new one
            }, 2000);
        } else {
            // ERROR! Something went wrong
            // Check if session expired (server returns 401)
            if (response.status === 401) {
                document.getElementById('errorMessage').textContent = result.error || 'Uw sessie is verlopen. U wordt doorgestuurd naar de inlogpagina...';
                document.getElementById('errorMessage').style.display = 'block';
                
                // Save their booking attempt so we can continue after login
                sessionStorage.setItem('pendingBooking', JSON.stringify(formData));
                // Redirect to login after 2 seconds
                setTimeout(() => {
                    window.location.href = '/arcrooms/login?redirect=book';
                }, 2000);
            } else {
                // Some other error (room not found, time conflict, etc.)
                document.getElementById('errorMessage').textContent = 'Fout: ' + (result.error || 'Onbekende fout');
                document.getElementById('errorMessage').style.display = 'block';  // Show error message
            }
        }
    } catch (error) {
        // Network error or other unexpected problem
        document.getElementById('errorMessage').textContent = 'Fout bij boeken: ' + error.message;
        document.getElementById('errorMessage').style.display = 'block';
    }
});

// ========================================
// UTILITY FUNCTIONS
// ========================================
// Small helper functions used throughout the code

/**
 * Format a date string to show time (wraps our timezone helper)
 * @param {string} dateStr - ISO date string
 * @returns {string} - Formatted time like "14:30"
 */
function formatTime(dateStr) {
    return formatTimeAmsterdam(dateStr);
}

/**
 * Format a date string to show full date in Dutch
 * @param {string} dateStr - ISO date string
 * @returns {string} - Formatted date like "maandag 4 december 2025"
 */
function formatDate(dateStr) {
    const date = new Date(dateStr);
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    return date.toLocaleDateString('nl-NL', options);
}

/**
 * Check if a date string is today
 * @param {string} dateStr - ISO date string
 * @returns {boolean} - True if the date is today
 */
function isToday(dateStr) {
    const date = new Date(dateStr);
    const today = new Date();
    return date.toDateString() === today.toDateString();
}

/**
 * Get date key in YYYY-MM-DD format
 * @param {string} dateStr - ISO date string
 * @returns {string} - Date in format "2025-12-04"
 */
function getDateKey(dateStr) {
    const date = new Date(dateStr);
    return date.toISOString().split('T')[0];
}

// ========================================
// DATA LOADING FUNCTIONS
// ========================================
// These functions fetch data from the server

/**
 * Load all rooms data from the server
 * Also loads working hours for each room
 * This runs once when the page loads
 */
async function loadRoomsData() {
    try {
        // Fetch list of all rooms
        const response = await fetch('/arcrooms/api/rooms');
        const data = await response.json();
        let rooms = data.rooms || [];
        
        // If URL has ?room=xxx@svarc.nl, filter to show only that room
        if (filterRoomEmail) {
            rooms = rooms.filter(room => room.emailAddress.toLowerCase() === filterRoomEmail.toLowerCase());
            
            // Show a little indicator that filtering is active
            if (rooms.length > 0) {
                const filterDiv = document.getElementById('roomFilter');
                filterDiv.textContent = `🔍 Filter actief: ${rooms[0].displayName}`;
                filterDiv.style.display = 'block';
            }
        }
        
        allRoomsData = rooms;  // Store rooms globally
        
        // ========================================
        // LOAD WORKING HOURS FOR ALL ROOMS
        // ========================================
        // We do this in PARALLEL to make it faster
        // Instead of loading one room's hours, then the next, then the next...
        // We load them all at the same time!
        const workingHoursPromises = allRoomsData.map(async (room) => {
            try {
                const whResponse = await fetch(`/arcrooms/api/working-hours/${encodeURIComponent(room.emailAddress)}`);
                if (whResponse.ok) {
                    workingHoursData[room.emailAddress] = await whResponse.json();  // Store working hours
                } else {
                    console.log(`No working hours for ${room.displayName}`);
                    workingHoursData[room.emailAddress] = null;  // No working hours set
                }
            } catch (error) {
                console.log(`Error loading working hours for ${room.displayName}:`, error);
                workingHoursData[room.emailAddress] = null;
            }
        });
        
        // Wait for all working hours requests to complete
        await Promise.all(workingHoursPromises);
    } catch (error) {
        console.error('Error loading rooms data:', error);
    }
}

/**
 * Load all meetings from the server
 * This fetches all meetings for all rooms and displays them
 */
async function loadMeetings() {
    try {
        // Fetch meetings from server
        const response = await fetch('/arcrooms/api/meetings');
        const data = await response.json();
        let meetings = data.meetings;
        
        // Filter meetings by room if specified in URL
        if (filterRoomEmail) {
            const filteredRoomNames = allRoomsData.map(r => r.displayName);
            meetings = meetings.filter(m => filteredRoomNames.includes(m.room));
        }
        
        // Store all meetings for use
        allMeetingsData = meetings;

        // Huidige datum
        document.getElementById('currentDate').textContent = formatDate(new Date());

        // Vergaderingen van vandaag
        const todayMeetings = meetings.filter(m => isToday(m.start));
        const todayContainer = document.getElementById('todayMeetings');
        
        if (todayMeetings.length === 0) {
            todayContainer.innerHTML = '<div class="no-meetings">Geen vergaderingen gepland voor vandaag</div>';
        } else {
            todayMeetings.sort((a, b) => new Date(a.start) - new Date(b.start));
            todayContainer.innerHTML = todayMeetings.map(meeting => {
                // Only show pending status if room is NOT the organizer (invited meetings only)
                const isPending = !meeting.isOrganizer && (meeting.roomResponse === 'none' || meeting.roomResponse === 'tentativelyAccepted');
                const statusText = isPending ? ' (wacht op goedkeuring)' : '';
                return `
                <div class="meeting" onclick="window.open('https://outlook.office365.com/calendar/item/${encodeURIComponent(meeting.id)}', 'outlook', 'width=1000,height=800,scrollbars=yes,resizable=yes')" style="cursor: pointer;">
                    <div class="meeting-time">${formatTime(meeting.start)} - ${formatTime(meeting.end)}</div>
                    <div class="meeting-title">${meeting.subject}</div>
                    <div class="meeting-location">📍 ${meeting.room}${statusText}</div>
                </div>
            `}).join('');
        }

        // Komende 5 dagen kalender
        const weekContainer = document.getElementById('weekCalendar');
        const dayGroups = {};
        
        // Initialiseer komende 5 dagen
        for (let i = 0; i < 5; i++) {
            const date = new Date();
            date.setDate(date.getDate() + i);
            const key = date.toISOString().split('T')[0];
            dayGroups[key] = {
                date: date,
                meetings: []
            };
        }

        // Groepeer vergaderingen per dag
        meetings.forEach(meeting => {
            const key = getDateKey(meeting.start);
            if (dayGroups[key]) {
                dayGroups[key].meetings.push(meeting);
            }
        });

        // Render kalender
        weekContainer.innerHTML = Object.values(dayGroups).map(day => {
            const dayMeetings = day.meetings.sort((a, b) => new Date(a.start) - new Date(b.start));
            return `
                <div class="day-card">
                    <div class="day-header">${day.date.toLocaleDateString('nl-NL', { weekday: 'long' })}</div>
                    <div class="day-date">${day.date.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' })}</div>
                    ${dayMeetings.length === 0 ? '<div style="text-align: center; color: #ccc; font-size: 0.9em; padding: 20px;">Geen vergaderingen</div>' : 
                        dayMeetings.map(m => {
                            // Only show pending status if room is NOT the organizer (invited meetings only)
                            const isPending = !m.isOrganizer && (m.roomResponse === 'none' || m.roomResponse === 'tentativelyAccepted');
                            const statusText = isPending ? ' (wacht op goedkeuring)' : '';
                            return `
                            <div class="mini-meeting" onclick="window.open('https://outlook.office365.com/calendar/item/${encodeURIComponent(m.id)}', 'outlook', 'width=1000,height=800,scrollbars=yes,resizable=yes')" style="cursor: pointer;">
                                <div class="mini-meeting-time">${formatTime(m.start)} - ${formatTime(m.end)}</div>
                                <div class="mini-meeting-title">${m.subject}</div>
                                <div class="mini-meeting-room">${m.room}${statusText}</div>
                            </div>
                        `}).join('')
                    }
                </div>
            `;
        }).join('');

    } catch (error) {
        console.error('Fout bij laden vergaderingen:', error);
        document.getElementById('todayMeetings').innerHTML = '<div class="no-meetings">Fout bij laden van vergaderingen</div>';
    }
}

function renderAvailabilityGrid(meetings) {
    const availabilityContainer = document.getElementById('availabilityGrid');
    
    // Get all defined rooms from ROOM_BOOKING_RULES or from meetings
    const allRooms = new Set();
    
    // Add rooms from meetings
    meetings.forEach(m => allRooms.add(m.room));
    
    // Add predefined rooms from allRoomsData
    allRoomsData.forEach(room => {
        allRooms.add(room.displayName);
    });
    
    // Convert Set to sorted Array
    const rooms = Array.from(allRooms).sort();
    // Call the actual grid rendering function
    renderGrid(rooms, meetings);
}

// ========================================
// RENDER GRID FUNCTION
// ========================================
// This creates the actual HTML for the availability grid
// It's a complex function that shows room availability for the next 7 days

/**
 * Render the actual grid HTML
 * @param {Array} rooms - Array of room names
 * @param {Array} meetings - Array of all meetings
 */
function renderGrid(rooms, meetings) {
    const availabilityContainer = document.getElementById('availabilityGrid');
    
    // ========================================
    // CREATE 7 DAYS ARRAY
    // ========================================
    // Generate array of the next 7 days starting from today
    const days = [];
    for (let i = 0; i < 7; i++) {
        const date = new Date();
        date.setDate(date.getDate() + i);  // Add i days to today
        days.push(date);
    }
    
    // ========================================
    // CALCULATE AVAILABILITY FOR EACH ROOM/DAY
    // ========================================
    // Build a data structure: availability[roomName][dateKey] = {status, count}
    const availability = {};
    rooms.forEach(room => {
        availability[room] = {};
        days.forEach(day => {
            const dayKey = day.toISOString().split('T')[0];  // Get YYYY-MM-DD
            // Find all meetings for this room on this day
            const dayMeetings = meetings.filter(m => 
                m.room === room && 
                getDateKey(m.start) === dayKey
            );
            
            // Calculate how many hours this room is booked
            let totalHours = 0;
            dayMeetings.forEach(m => {
                const start = new Date(m.start);
                const end = new Date(m.end);
                totalHours += (end - start) / (1000 * 60 * 60);  // Convert milliseconds to hours
            });
            
            // Classify availability:
            // - free: 0 hours booked (green)
            // - partial: less than 4 hours booked (yellow/orange)
            // - busy: 4 or more hours booked (red)
            if (totalHours === 0) {
                availability[room][dayKey] = { status: 'free', count: 0 };
            } else if (totalHours < 4) {
                availability[room][dayKey] = { status: 'partial', count: dayMeetings.length };
            } else {
                availability[room][dayKey] = { status: 'busy', count: dayMeetings.length };
            }
        });
    });
    
    // ========================================
    // BUILD THE GRID HTML
    // ========================================
    let html = '<div class="availability-grid">';
    
    // Header row (days of week)
    html += '<div class="availability-header"></div>';  // Empty cell in top-left corner
    days.forEach(day => {
        // Show day name and date like "ma 4/12"
        html += `<div class="availability-header">${day.toLocaleDateString('nl-NL', { weekday: 'short' })}<br>${day.getDate()}/${day.getMonth() + 1}</div>`;
    });
    
    // Room rows (one row per room)
    rooms.forEach(room => {
        html += `<div class="availability-room">${room}</div>`;  // Room name on left
        days.forEach(day => {
            const dayKey = day.toISOString().split('T')[0];
            const avail = availability[room][dayKey];
            
            // ========================================
            // COUNT MEETINGS BY TIME OF DAY
            // ========================================
            // For the tooltip, show how many meetings in morning/afternoon/evening
            const dayMeetings = allMeetingsData.filter(m => 
                m.room === room && 
                getDateKey(m.start) === dayKey
            );
            
            // Count morning meetings (0:00 - 11:59)
            const morning = dayMeetings.filter(m => {
                const { hour } = getAmsterdamTime(m.start);
                return hour >= 0 && hour < 12;
            }).length;
            
            // Count afternoon meetings (12:00 - 17:59)
            const afternoon = dayMeetings.filter(m => {
                const { hour } = getAmsterdamTime(m.start);
                return hour >= 12 && hour < 18;
            }).length;
            
            // Count evening meetings (18:00 and later)
            const evening = dayMeetings.filter(m => {
                const { hour } = getAmsterdamTime(m.start);
                return hour >= 18;
            }).length;
            
            // ========================================
            // CHECK WORKING HOURS
            // ========================================
            // See if this room is even open on this day
            const roomData = allRoomsData.find(r => r.displayName === room);
            const workingHours = roomData ? workingHoursData[roomData.emailAddress] : null;
            const dayOfWeek = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][day.getDay()];
            
            // Helper function: does this room have working hours in this time range?
            const hasWorkingHours = (startHour, endHour) => {
                if (!workingHours || !workingHours.timeSlots || workingHours.timeSlots.length === 0) {
                    return true;  // No restrictions means always available
                }
                
                // Get working hours for this day of week
                const daySlots = workingHours.timeSlots.filter(ts => ts.daysOfWeek && ts.daysOfWeek.includes(dayOfWeek));
                if (daySlots.length === 0) {
                    return false;  // Room is closed this day
                }
                
                // Check if any working hour block overlaps with our time range
                return daySlots.some(ts => {
                    const [whStartH, whStartM] = ts.startTime.split(':').map(Number);
                    const [whEndH, whEndM] = ts.endTime.split(':').map(Number);
                    const whStart = whStartH + whStartM / 60;
                    const whEnd = whEndH + whEndM / 60;
                    
                    // Check if working hours overlap with this time period
                    return whStart < endHour && whEnd > startHour;
                });
            };
            
            const morningOpen = hasWorkingHours(0, 12);
            const afternoonOpen = hasWorkingHours(12, 18);
            const eveningOpen = hasWorkingHours(18, 24);
            
            const getTimeClass = (count, isOpen) => {
                if (!isOpen) return 'closed';
                if (count === 0) return '';
                if (count === 1) return 'partial';
                return 'busy';
            };
            
            const getTimeDisplay = (count, isOpen) => {
                if (!isOpen) return 'X';
                return count || '✓';
            };
            
            const title = `${avail.count} vergadering(en) - Och: ${morning}, Mid: ${afternoon}, Av: ${evening} - Klik om te boeken`;
            
            // Use data attribute to avoid HTML encoding issues with room names containing special characters
            html += `<div class="availability-cell" 
                          title="${title}"
                          data-room="${room.replace(/"/g, '&quot;')}"
                          data-date="${day.toISOString()}"
                          onclick="openBookingModal(this.getAttribute('data-room'), new Date(this.getAttribute('data-date')))">
                <div class="availability-time-sections">
                    <div class="availability-time-section ${getTimeClass(morning, morningOpen)}">${getTimeDisplay(morning, morningOpen)}</div>
                    <div class="availability-time-section ${getTimeClass(afternoon, afternoonOpen)}">${getTimeDisplay(afternoon, afternoonOpen)}</div>
                    <div class="availability-time-section ${getTimeClass(evening, eveningOpen)}">${getTimeDisplay(evening, eveningOpen)}</div>
                </div>
            </div>`;
        });
    });
    
    html += '</div>';
    availabilityContainer.innerHTML = html;
}

// Laad direct en ververs elke 5 minuten
async function init() {
    // Load rooms and meetings in PARALLEL for faster initial load
    await Promise.all([
        loadRoomsData(),
        loadMeetings()
    ]);
    // Render availability grid after both rooms (with working hours) and meetings are loaded
    renderAvailabilityGrid(allMeetingsData);
    
    // Generate QR code for booking
    generateBookingQRCode();
}

function generateBookingQRCode() {
    const container = document.getElementById('qrCodeContainer');
    if (!container) return;
    
    // Get current URL and add /login with booking redirect
    const baseUrl = window.location.origin + window.location.pathname;
    const bookingUrl = baseUrl.replace('/arcrooms/', '/arcrooms/login?redirect=booking');
    
    // Use QR Server API to generate QR code
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=${encodeURIComponent(bookingUrl)}`;
    
    container.innerHTML = `
        <div style="display: inline-block; cursor: pointer;" onclick="handleQRCodeClick(event)">
            <img src="${qrUrl}" 
                 alt="QR Code voor vergadering boeken" 
                 style="width: 100px; height: 100px; border: 2px solid #e30613; border-radius: 5px; background: white; padding: 5px; transition: transform 0.2s;"
                 title="Klik of scan om vergadering te boeken"
                 onmouseover="this.style.transform='scale(1.05)'"
                 onmouseout="this.style.transform='scale(1)'">
        </div>
    `;
}

// ========================================
// QR CODE CLICK HANDLER
// ========================================
// Smart behavior: if logged in, open modal; if not, redirect to login

/**
 * Handle when user clicks the QR code
 * @param {Event} event - The click event
 * 
 * This function provides smart behavior:
 * - If user is already logged in: Open the booking form directly
 * - If user is NOT logged in: Redirect to login page
 * 
 * This way people who are already logged in can book quickly,
 * and people who aren't logged in get sent to the login page
 */
function handleQRCodeClick(event) {
    event.preventDefault();  // Stop any default link behavior
    
    // Check if user is logged in AND we have loaded rooms
    if (isLoggedIn && allRoomsData.length > 0) {
        // User is logged in! Open booking modal with first room and today's date
        const firstRoom = allRoomsData[0].displayName;
        openBookingModal(firstRoom, new Date());
    } else {
        // User is NOT logged in, send them to login page
        // After login, they'll be redirected back to booking
        window.location.href = '/arcrooms/login?redirect=booking';
    }
}

// ========================================
// START THE DASHBOARD
// ========================================
// Run initialization function to load all data
init();

// ========================================
// AUTO-REFRESH EVERY 5 MINUTES
// ========================================
// Automatically reload data every 5 minutes to keep dashboard up-to-date
// This runs in the background so the display always shows current information
setInterval(async () => {
    // Refresh rooms and meetings in parallel (same as init)
    await Promise.all([
        loadRoomsData(),   // Reload rooms and working hours
        loadMeetings()     // Reload meetings
    ]);
    // Re-render the availability grid with fresh data
    renderAvailabilityGrid(allMeetingsData);
}, 5 * 60 * 1000);  // 5 minutes * 60 seconds * 1000 milliseconds

