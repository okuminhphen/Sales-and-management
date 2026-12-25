/** SQL for the id of happyshop. Fixtures name it in every shop row, because the database never guesses a shop. */
export const HAPPYSHOP = "(SELECT id FROM stores WHERE slug = 'happyshop')";
/** The product form its categories use. */
export const HAPPYSHOP_PROFILE = "(SELECT industry_profile_id FROM stores WHERE slug = 'happyshop')";
