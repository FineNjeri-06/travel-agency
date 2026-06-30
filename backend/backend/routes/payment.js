const express =require('express');
const router =express.Router();

router.post('/create-payment-intent', async(req,res)=> {
    try{
        const {amount,currency='kes', bookingId} = req.body;

        if(!amount || amount<1){
            return res.status(400).json({
                success: false,
                message: 'Valid amount is required'
            });
        }
        // CONVERt KES TO CENTS
        const amountInCents = Math.round(amount* 100);
        
        const paymentIntent= await stripe.paymentIntents.create({
            amount: amountInCents,
            currency: currency.toLowerCase(),
            metadata: {
                bookingId: bookingId || 'unknown',
                integration: 'travel-agency'
            }
        });

        res.json ({
            success: true,
            clientSecret: paymentIntent.client_secret,
        });
    } catch (err) {
        console.error('Create payment intent error:', err);
        res.status(500).json({
            success: false,
            message: 'Internal server error'
        });
    }
});

//CONFIRM PAYMENT (WEBHOOK FOR STRIPE)
router.post('/webhook/stripe',express.raw({type: 'application/json'}),async(req,res)=>{
    const sig = req.headers['stripe-signature'];

    try {
        console.log('Stripe webhook recieved');

        res.json({recieved: true});
    } catch (error){
        console.error('webhook error:', error);
        res.status(400).json({error: 'webhook error'});
    }
});

// GET PAYMENT METHODS
router.get('/methods', (req,res)=> {
    res.json({
        success: true,
        methods: ['card', 'mpesa', 'bank_transfer']
    });
});
module.exports = router;