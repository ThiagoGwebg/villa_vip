const supabase = require('../config/supabase');

const getUserData = async (req, res) => {

  const { data, error } = await supabase
    .from('user_data')
    .select('cart, wishlist')
    .eq('user_id', req.user.id)
    .single();


  if (error && error.code !== 'PGRST116') {
    return res.status(500).json({ message: error.message, code: error.code });
  }

  res.json({ cart: data?.cart ?? [], wishlist: data?.wishlist ?? [] });
};

const saveUserData = async (req, res) => {
  const { cart, wishlist } = req.body;
  const userId = req.user.id;
  const cartData = Array.isArray(cart) ? cart : [];
  const wishlistData = Array.isArray(wishlist) ? wishlist : [];

  const { error } = await supabase
    .from('user_data')
    .upsert({ user_id: userId, cart: cartData, wishlist: wishlistData }, { onConflict: 'user_id' });

  if (error) {
    console.error('saveUserData error:', JSON.stringify(error));
    return res.status(500).json({ message: error.message, code: error.code });
  }

  res.json({ ok: true });
};

module.exports = { getUserData, saveUserData };
