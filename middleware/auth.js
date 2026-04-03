module.exports = {
    ensureAuth: function (req, res, next) {
        if (req.isAuthenticated()) {
            return next();
        } else {
            res.redirect('/');
        }
    },
    ensureRole: function (role) {
        return function (req, res, next) {
            if (req.user && req.user.role === role) {
                return next();
            } else {
                res.status(403).send('Unauthorized: You do not have access to this dashboard');
            }
        }
    }
};