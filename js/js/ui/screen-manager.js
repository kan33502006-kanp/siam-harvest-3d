
import { GAME_CONFIG }
    from '../config/game-config.js';

class ScreenManager {

    constructor() {
        this.currentScreen = null;
        this.notificationTimer = null;
    }

    show(screenName) {

        const screens =
            document.querySelectorAll('[data-screen]');

        const target = Array.from(screens).find(
            screen => screen.dataset.screen === screenName
        );

        if (!target) {
            console.error('Screen not found:', screenName);
            return false;
        }

        screens.forEach(screen => {
            screen.hidden = screen !== target;
        });

        this.currentScreen = screenName;

        return true;
    }

    setLoading(progress, message) {

        const value = Math.min(
            100,
            Math.max(0, Number(progress) || 0)
        );

        const progressBar =
            document.getElementById('loading-progress');

        const percentage =
            document.getElementById('loading-percentage');

        const status =
            document.getElementById('loading-status');

        if (progressBar) {
            progressBar.value = value;
        }

        if (percentage) {
            percentage.textContent = `${value}%`;
        }

        if (status) {
            status.textContent = message;
        }
    }

    notify(message, type = 'info') {

        const notification =
            document.getElementById('notification');

        if (!notification) return;

        clearTimeout(this.notificationTimer);

        notification.textContent = message;
        notification.dataset.type = type;
        notification.hidden = false;

        this.notificationTimer = setTimeout(() => {
            notification.hidden = true;
        }, GAME_CONFIG.ui.notificationDuration);
    }

    showError(message) {

        const errorMessage =
            document.getElementById('error-message');

        if (errorMessage) {
            errorMessage.textContent = message;
        }

        this.show('error');
    }

}

export const screenManager = new ScreenManager();
