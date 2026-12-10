import type {User} from 'firebase/auth';
export function isVerifiedGoogleCustomer(user:Pick<User,'uid'|'email'|'emailVerified'|'phoneNumber'|'providerData'>|null):boolean{
 if(!user?.uid)return false;
 const emailOk=!!(user.email&&user.emailVerified&&user.providerData.some(p=>['google.com','password'].includes(p.providerId)));
 const phoneOk=!!(user.phoneNumber&&user.providerData.some(p=>['custom','phone'].includes(p.providerId)));
 return emailOk||phoneOk;
}
