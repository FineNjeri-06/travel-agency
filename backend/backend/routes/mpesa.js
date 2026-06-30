const express =require('express');
const axios=require('axios');
const crypto= require('crypto');
const router=express.Router();

//CONFIGURATION FOR MPESA
const consumerKey= process.env.MPESA_CONSUMER_KEY;
const consumerSecret= process.env.MPESA_CONSUMER_SECRET;
const passkey= process.env.MPESA_PASSKEY;
const shortcode= process.env.MPESA_SHORTCODE;
const environment= process.env.MPESA_ENVIRONMENT || 'sandbox';

//THE BASE URL FOR DARAJA API
const baseURL = environment ==='production' ?'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke';

//GET THE AUTHENTICATION TOKEN FROM DARAJA API
async function getAccessToken(){
    const auth = Buffer.from(`${consumerKey}:${consumerSecret}`).toString('base64');
    try {
        const response = await axios.get(
            `${baseURL}/oauth/v1/generate?grant_type=client_credentials`,
            {
                headers: {
                    Authorization: `Basic ${auth}`
                }
            }
        );
        return response.data.access_token;
    }catch (error){
        console.error('Error getting access token:', error.response?.data || error.message);
        throw error;
    }
}
// GENERATE A PASSWORD FOR STK PUSH
function generatePassword(){
    const timestamp = getTimestamp();
    const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');
    return {password, timestamp};

}

function getTimestamp(){
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    return `${year}${month}${day}${hours}${minutes}${seconds}`;
}

// STK PUSH ENDPOINT
router.post('/stk-push', async (req, res) => {
    try {
        const {phoneNumber, amount, accountReference, transactionDesc} = req.body;
        //TO VALIDATE INPUT
        if (!phoneNumber || !amount){
            return res.status(400).json({
                success: false,
                message: 'phone number and amount required'
            });
        }
        // REQUIRED FORMAT FOR THE PHONE NUMBER (254XXXXXXX)
        let formattedPhone = phoneNumber.toString().replace(/\D/g, '');
        if (formattedPhone.startsWith('0')){
            formattedPhone = '254' + formattedPhone.substring(1);
        } else if (formattedPhone.startsWith('7') || formattedPhone.startsWith('1')){
            formattedPhone = '254' + formattedPhone;
        }
        if (formattedPhone.length !== 12){
            return res.status(400).json({
                success: false,
                message: 'Invalid Phone Number Format'
            });
        }
        const token = await getAccessToken();
        const {password, timestamp} = generatePassword();

        const callbackURL = `${req.protocol}://${req.get('host')}/api/mpesa/callback`;

        const requestBody ={
            BusinessShortCode: shortcode,
            Password: password,
            Timestamp: timestamp,
            TransactionType: 'CustomerPayBillOnline',
            Amount: Math.round(amount),
            PartyA: formattedPhone,
            PartyB: shortcode,
            PhoneNumber: formattedPhone,
            CallBackURL : callbackURL,
            AccountReference: accountReference || 'TravelPayment',
            TransactionDesc: transactionDesc || 'Travel Agency Payment'
        };
        console.log('sending STK Push:', requestBody);
        const response = await axios.post(
            `${baseURL}/mpesa/stkpush/v1/processrequest`,
            requestBody,
            {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            }
        );
        res.json({
            success: true,
            data: response.data
        });
    }catch (error){
        console.error('Query Error:', error.response?.data || error.message);
        res.status(500).json({
            success: false,
            message: 'Query failed',
            error: error.response?.data || error.message
        });
    }
});

module.exports= router;